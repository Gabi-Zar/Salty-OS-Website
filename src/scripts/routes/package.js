import Numworks from "salty-os.js";
import { userThemes, onPackChange, addToPack, removeFromPack, moveInPack, clearPack, sizeOfTheme, packSize } from "../common/archive.js";
import { buildThemesBinary } from "../common/themes-utils.js";
import { registerSimulator, loadThemeArea, selectTheme } from "../common/simulator.js";
import { createFlashOverlay, flashSteps } from "../common/flash.js";
import * as account from "../common/account.js";
import { accountErrorText } from "../common/account-popup.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let i18n = {};
const format = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

const SUPPORTED_MODELS = ["0110", "0115", "0120"];
const LOCAL_THEMES_KEY = "localThemes";

function confirmClick(button, label, action) {
    let timer;
    const reset = () => {
        clearTimeout(timer);
        delete button.dataset.armed;
        button.textContent = label;
    };
    button.textContent = label;
    button.addEventListener("click", () => {
        if (button.dataset.armed) {
            reset();
            action();
            return;
        }
        button.dataset.armed = "1";
        button.textContent = i18n.rowConfirm;
        timer = setTimeout(reset, 3000);
    });
}

function newElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

export function initPackage() {
    i18n = document.getElementById("package-i18n").dataset;

    const prefix = document.getElementById("package").dataset.prefix;
    const viewer = createViewer();

    const tabs = {
        pack: { button: document.getElementById("tab-pack"), panel: document.getElementById("panel-pack"), list: document.getElementById("pack-list"), themes: userThemes },
        local: { button: document.getElementById("tab-local"), panel: document.getElementById("panel-local"), list: document.getElementById("local-list"), themes: [] },
        published: { button: document.getElementById("tab-published"), panel: document.getElementById("panel-published"), list: document.getElementById("published-list"), themes: [] },
    };
    let activeTab = "pack";

    function activate(name) {
        activeTab = name;
        for (const [other, tab] of Object.entries(tabs)) {
            tab.button.setAttribute("aria-selected", String(other === name));
            tab.panel.classList.toggle("hidden", other !== name);
        }
        document.getElementById("pack-send-block").classList.toggle("hidden", name !== "pack");
        history.replaceState(null, "", name === "pack" ? window.location.pathname + window.location.search : `#${name}`);
        viewer.show(tabs[name].list, tabs[name].themes, true);
    }

    function setThemes(name, themes) {
        tabs[name].themes = themes;
        if (name === activeTab) viewer.show(tabs[name].list, themes);
    }

    for (const [name, tab] of Object.entries(tabs)) tab.button.addEventListener("click", () => activate(name));

    initPackList();
    initFlash();
    initLocalThemes();
    initPublished();

    const requested = window.location.hash.slice(1);
    activate(requested === "local" || (requested === "published" && account.isSignedIn()) ? requested : "pack");

    function createViewer() {
        const sim = document.getElementById("pack-viewer");
        const iframe = document.getElementById("pack-simulator");
        const label = document.getElementById("pack-sim-label");

        let list = null;
        let themes = [];
        let index = -1;
        let selectedTheme = null;
        let simulator = null;
        let loaded = null;
        let token = 0;

        const sameThemes = (a, b) => a.length === b.length && a.every((theme, i) => theme === b[i]);

        function highlight() {
            list?.querySelectorAll(".pack-item").forEach((item, i) => item.classList.toggle("selected", i === index));
            label.textContent = index >= 0 ? `${index + 1} / ${themes.length} - ${themes[index].name}` : "";
            if (loaded && index >= 0 && sameThemes(loaded, themes)) selectTheme(simulator, index + 1);
        }

        async function sync() {
            if (themes.length === 0) return;
            if (sameThemes(loaded ?? [], themes)) return highlight();
            if (!simulator) {
                iframe.src = iframe.dataset.src;
                simulator = registerSimulator(iframe);
            }

            const mine = ++token;
            const wanted = [...themes];
            try {
                const bin = await buildThemesBinary(wanted);
                if (mine !== token) return;
                const result = await loadThemeArea(simulator, bin);
                if (mine !== token) return;
                if (result.code !== 0) throw new Error(`rejected by the simulator, code ${result.code}`);
            } catch (err) {
                if (mine === token) loaded = null;
                console.error("The themes cannot be shown in the simulator", err);
                return;
            }
            loaded = wanted;
            highlight();
        }

        return {
            show(newList, newThemes, reset = false) {
                const previous = index;
                let next = -1;
                if (!reset && selectedTheme) {
                    let best = Infinity;
                    newThemes.forEach((theme, i) => {
                        if (theme === selectedTheme && Math.abs(i - previous) < best) [best, next] = [Math.abs(i - previous), i];
                    });
                }
                if (next < 0 && newThemes.length > 0) next = reset ? 0 : Math.min(Math.max(previous, 0), newThemes.length - 1);
                list = newList;
                themes = newThemes;
                index = next;
                selectedTheme = themes[index] ?? null;
                sim.classList.toggle("hidden", themes.length === 0);
                highlight();
                sync();
            },
            select(i) {
                if (themes.length === 0) return;
                index = (i + themes.length) % themes.length;
                selectedTheme = themes[index];
                highlight();
            },
            get index() {
                return index;
            },
        };
    }

    document.getElementById("pack-prev").addEventListener("click", () => viewer.select(viewer.index - 1));
    document.getElementById("pack-next").addEventListener("click", () => viewer.select(viewer.index + 1));

    function initPackList() {
        const list = document.getElementById("pack-list");
        const emptyText = document.getElementById("pack-empty");
        const clearButton = document.getElementById("pack-clear");
        let dragFrom = -1;

        function buildItem(theme, index) {
            const item = newElement("li", "pack-item");
            item.draggable = true;
            item.dataset.index = index;

            const name = newElement("button", "pack-name", theme.name);
            name.type = "button";
            name.addEventListener("click", () => viewer.select(index));

            const meta = newElement("span", "pack-meta");
            if (theme.pseudo) meta.append(newElement("span", "pack-author", theme.pseudo));
            const size = newElement("span", "pack-size");
            sizeOfTheme(theme)
                .then((bytes) => (size.textContent = kib(bytes)))
                .catch(() => {});
            meta.append(size);

            const actions = newElement("span", "pack-actions");
            for (const [text, title, handler, disabled] of [
                ["↑", i18n.moveUp, () => moveInPack(index, index - 1), index === 0],
                ["↓", i18n.moveDown, () => moveInPack(index, index + 1), index === userThemes.length - 1],
                ["✕", i18n.remove, () => removeFromPack(index), false],
            ]) {
                const button = newElement("button", "icon-button", text);
                button.type = "button";
                button.title = button.ariaLabel = title;
                button.disabled = disabled;
                button.addEventListener("click", handler);
                actions.append(button);
            }

            item.append(newElement("span", "pack-handle", "⠿"), name, meta, actions);
            return item;
        }

        function render() {
            list.replaceChildren(...userThemes.map(buildItem));
            emptyText.classList.toggle("hidden", userThemes.length > 0);
            clearButton.classList.toggle("hidden", userThemes.length === 0);
            setThemes("pack", userThemes);
        }

        onPackChange(render);
        confirmClick(clearButton, i18n.clear, clearPack);

        list.addEventListener("dragstart", (e) => {
            const item = e.target.closest(".pack-item");
            if (!item) return;
            dragFrom = Number(item.dataset.index);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", String(dragFrom));
            item.classList.add("dragging");
        });
        list.addEventListener("dragover", (e) => {
            if (dragFrom < 0) return;
            e.preventDefault();
            list.querySelectorAll(".drop-target").forEach((other) => other.classList.remove("drop-target"));
            e.target.closest(".pack-item")?.classList.add("drop-target");
        });
        list.addEventListener("drop", (e) => {
            const item = e.target.closest(".pack-item");
            if (dragFrom < 0 || !item) return;
            e.preventDefault();
            const from = dragFrom;
            dragFrom = -1;
            moveInPack(from, Number(item.dataset.index));
        });
        list.addEventListener("dragend", () => {
            dragFrom = -1;
            list.querySelectorAll(".dragging, .drop-target").forEach((item) => item.classList.remove("dragging", "drop-target"));
        });

        render();
    }

    function initFlash() {
        const sendButton = document.getElementById("pack-send");
        const usb = "usb" in navigator;

        let state = usb ? "idle" : "no-usb";
        let info = null;
        let slot = "";

        const themesArea = () => info[`slot${slot}`].saltyOS.themesArea[slot];

        function render() {
            let text = "";
            let title = "";
            let enabled = false;

            if (state === "ready") {
                if (userThemes.length === 0) {
                    title = i18n.empty;
                    text = i18n.error;
                } else {
                    enabled = true;
                    text = i18n.flashSend;
                }
            } else if (state === "idle") {
                enabled = true;
                text = i18n.flashIdle;
            } else {
                text = i18n.flashError;
                title = { "no-salty": i18n.flashNoSalty, unsupported: i18n.flashUnsupported, error: "", "no-usb": i18n.flashNoUsb }[state];
            }

            sendButton.setAttribute("aria-disabled", String(!enabled));
            sendButton.title = title;
            sendButton.innerText = text;
        }

        function setState(next) {
            state = next;
            render();
        }

        if (!usb) {
            render();
            return;
        }

        const overlay = createFlashOverlay();
        const calculator = new Numworks();

        async function connect() {
            calculator.stopAutoConnect();
            try {
                if (!SUPPORTED_MODELS.includes(calculator.getModel())) return setState("unsupported");
                info = await calculator.getPlatformInfo();
                if (info.mode === "legacy") return setState("unsupported");

                const slots = [info.slot?.name, "A", "B"].filter((s) => s && s !== "Bootloader");
                const preferred = [...new Set(slots)];

                for (const candidate of preferred) {
                    if (info[`slot${candidate}`]?.saltyOS?.installed) {
                        slot = candidate;
                        return setState("ready");
                    }
                }
                setState("no-salty");
            } catch (err) {
                console.error(err);
                setState("error");
            }
        }

        async function send() {
            const area = themesArea();

            overlay.show();
            try {
                const bin = await buildThemesBinary(userThemes);
                if (bin.byteLength > area.size) throw new Error("the pack is larger than the themes area");
                await flashSteps(calculator, [{ address: area.start, buffer: bin }], overlay.setProgress);
                info = await calculator.getPlatformInfo();
            } catch (err) {
                console.error(err);
                overlay.error();
                return;
            }
            overlay.hide();
            render();
        }

        function disconnected() {
            setState("idle");
            calculator.autoConnect(connect);
        }

        calculator.autoConnect(connect);
        sendButton.addEventListener("click", () => {
            if (state === "ready") {
                if (sendButton.getAttribute("aria-disabled") === "false") send();
            } else {
                calculator.detect(connect, () => setState("error"));
            }
        });
        onPackChange(() => {
            render();
        });
        navigator.usb.addEventListener("disconnect", (e) => {
            calculator.onUnexpectedDisconnect(e, disconnected);
        });

        render();
    }

    function buildThemeRow(theme, kind, index, onDelete) {
        const item = newElement("li", "pack-item");

        const name = newElement("button", "pack-name", theme.name);
        name.type = "button";
        name.addEventListener("click", () => viewer.select(index));

        const meta = newElement("span", "pack-meta inline");
        if (kind !== "local") meta.append(newElement("span", `theme-badge ${theme.isApproved ? "approved" : "pending"}`, theme.isApproved ? i18n.badgeApproved : i18n.badgePending));
        if (theme.updatedAt) meta.append(newElement("span", "", format(i18n.rowUpdated, { date: new Date(theme.updatedAt).toLocaleDateString(document.documentElement.lang) })));
        const size = newElement("span");
        sizeOfTheme(theme)
            .then((bytes) => (size.textContent = kib(bytes)))
            .catch(() => {});
        meta.append(size);

        const actions = newElement("span", "pack-actions");
        const add = newElement("button", "row-button", i18n.rowAdd);
        add.type = "button";
        add.addEventListener("click", () => addToPack(theme));
        const edit = newElement("a", "row-button", i18n.rowEdit);
        edit.href = `${prefix}/themes/new?${kind === "local" ? `local=${index}` : `edit=${encodeURIComponent(theme.id)}`}`;
        const remove = newElement("button", "row-button danger");
        remove.type = "button";
        confirmClick(remove, i18n.rowDelete, onDelete);
        actions.append(add, edit, remove);

        item.append(name, meta, actions);
        return item;
    }

    function initLocalThemes() {
        const list = document.getElementById("local-list");
        const emptyText = document.getElementById("local-empty");

        function load() {
            try {
                const themes = JSON.parse(localStorage.getItem(LOCAL_THEMES_KEY));
                console.log(themes);
                return Array.isArray(themes) ? themes.filter((theme) => theme && typeof theme.name === "string") : [];
            } catch {
                return [];
            }
        }

        function render() {
            const themes = load();
            list.replaceChildren(
                ...themes.map((theme, index) =>
                    buildThemeRow(theme, "local", index, () => {
                        const current = load();
                        current.splice(index, 1);
                        try {
                            localStorage.setItem(LOCAL_THEMES_KEY, JSON.stringify(current));
                        } catch (err) {
                            console.error(err);
                        }
                        render();
                    }),
                ),
            );
            emptyText.classList.toggle("hidden", themes.length > 0);
            setThemes("local", themes);
        }

        render();
    }

    function initPublished() {
        const list = document.getElementById("published-list");
        const emptyText = document.getElementById("published-empty");
        const errorText = document.getElementById("published-error");

        function showError(err) {
            errorText.textContent = accountErrorText(err);
            errorText.classList.remove("hidden");
        }

        async function load() {
            errorText.classList.add("hidden");
            try {
                const result = await account.fetchMyThemes();
                if (!account.isSignedIn()) return;
                list.replaceChildren(
                    ...result.themes.map((theme, index) =>
                        buildThemeRow(theme, "published", index, async () => {
                            try {
                                await account.deleteTheme(theme.id);
                                await load();
                            } catch (err) {
                                showError(err);
                            }
                        }),
                    ),
                );
                emptyText.classList.toggle("hidden", result.themes.length > 0);
                setThemes("published", result.themes);
            } catch (err) {
                if (err.status !== 401) showError(err);
            }
        }

        function refresh() {
            const signedIn = account.isSignedIn();
            tabs.published.button.classList.toggle("hidden", !signedIn);
            list.replaceChildren();
            emptyText.classList.add("hidden");
            errorText.classList.add("hidden");
            setThemes("published", []);
            if (!signedIn && activeTab === "published") activate("pack");
            if (signedIn) load();
        }

        account.onAccountChange(refresh);
        refresh();
    }
}
