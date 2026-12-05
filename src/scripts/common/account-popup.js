import * as account from "./account.js";

const PSEUDO_PATTERN = /^[\p{L}\p{N}_.-]{3,15}$/u;

export function accountMessages() {
    return document.getElementById("account-i18n").dataset;
}

export function accountErrorText(err) {
    const i18n = accountMessages();
    return { 400: i18n.errorPseudo, 401: i18n.errorKey, 409: i18n.errorTaken, 429: i18n.errorLimit, 0: i18n.errorNetwork }[err.status] ?? i18n.errorGeneric;
}

export function initAccountPopup() {
    const i18n = accountMessages();
    const popup = document.getElementById("account-popup");
    const trigger = document.getElementById("account-button");
    let wantsCreate = false;

    function showError(id, err) {
        const element = document.getElementById(id);
        element.textContent = accountErrorText(err);
        element.classList.remove("hidden");
    }

    function hideErrors() {
        for (const id of ["login-error", "create-error", "delete-error"]) document.getElementById(id).classList.add("hidden");
    }

    const isOpen = () => !popup.classList.contains("hidden");

    function open() {
        popup.classList.remove("hidden");
        trigger.setAttribute("aria-expanded", "true");
        popup.querySelector("input:not([readonly]):not(.hidden)")?.focus();
    }

    function close() {
        popup.classList.add("hidden");
        trigger.setAttribute("aria-expanded", "false");
    }

    function showElementsForState(root, state) {
        root.dataset.state = state;
        for (const element of root.querySelectorAll("[data-when]")) {
            element.classList.toggle("hidden", !element.dataset.when.split(" ").includes(state));
        }
    }

    async function refresh() {
        hideErrors();
        if (!account.getKey()) {
            showElementsForState(popup, wantsCreate ? "create" : "signed-out");
        } else if (account.isKeyPending()) {
            document.getElementById("new-key").value = account.getKey();
            showElementsForState(popup, "new-key");
            open();
        } else {
            document.getElementById("new-key").value = "";
            showElementsForState(popup, "signed-in");
            showPseudo(account.getPseudo());
            try {
                showPseudo((await account.fetchMe()).pseudo);
            } catch {}
        }
        if (!account.isSignedIn()) showPseudo("");
    }

    function showPseudo(pseudo) {
        document.getElementById("account-pseudo").textContent = pseudo ? i18n.signedIn.replace("{pseudo}", pseudo) : "";
        document.getElementById("account-name").textContent = pseudo;
        document.getElementById("account-name").classList.toggle("hidden", !pseudo);
    }

    trigger.addEventListener("click", () => (isOpen() ? close() : open()));
    document.getElementById("account-close").addEventListener("click", close);
    document.addEventListener("click", (e) => {
        if (isOpen() && !e.target.closest(".account-menu") && !account.isKeyPending()) close();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && isOpen() && !account.isKeyPending()) {
            close();
            trigger.focus();
        }
    });

    document.getElementById("show-create").addEventListener("click", () => {
        wantsCreate = true;
        refresh().then(() => document.getElementById("create-pseudo").focus());
    });
    document.getElementById("show-login").addEventListener("click", () => {
        wantsCreate = false;
        refresh().then(() => document.getElementById("login-key").focus());
    });

    document.getElementById("create-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        hideErrors();
        const wanted = document.getElementById("create-pseudo").value.trim().normalize("NFKC");
        console.log(wanted);
        console.log(PSEUDO_PATTERN.test(wanted));
        if (!PSEUDO_PATTERN.test(wanted)) return showError("create-error", { status: 400 });
        try {
            await account.createAccount(wanted);
            document.getElementById("create-pseudo").value = "";
            wantsCreate = false;
        } catch (err) {
            showError("create-error", err);
        }
    });

    document.getElementById("login-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        hideErrors();
        try {
            await account.signIn(document.getElementById("login-key").value.trim());
            document.getElementById("login-key").value = "";
            close();
        } catch (err) {
            showError("login-error", err);
        }
    });

    document.getElementById("key-copy").addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(document.getElementById("new-key").value);
        } catch {
            document.getElementById("new-key").select();
        }
        const copyButton = document.getElementById("key-copy");
        const previous = copyButton.textContent;
        copyButton.textContent = i18n.copied;
        copyButton.disabled = true;
        setTimeout(() => {
            copyButton.textContent = previous;
            copyButton.disabled = false;
        }, 1500);
    });

    document.getElementById("key-download").addEventListener("click", () => {
        const url = URL.createObjectURL(new Blob([`${document.getElementById("new-key").value}\n`], { type: "text/plain" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "salty-os-key.txt";
        link.click();
        URL.revokeObjectURL(url);
    });

    document.getElementById("key-saved").addEventListener("click", () => {
        account.confirmKeySaved();
        close();
    });

    document.getElementById("sign-out").addEventListener("click", () => {
        account.signOut();
        close();
    });

    const deleteButton = document.getElementById("delete-account");
    let deleteTimer;
    function resetDelete() {
        clearTimeout(deleteTimer);
        delete deleteButton.dataset.armed;
        deleteButton.textContent = i18n.deleteButton;
    }
    deleteButton.addEventListener("click", async () => {
        document.getElementById("delete-error").classList.add("hidden");
        if (!deleteButton.dataset.armed) {
            deleteButton.dataset.armed = "1";
            deleteButton.textContent = i18n.deleteConfirm;
            deleteTimer = setTimeout(resetDelete, 3000);
            return;
        }
        resetDelete();
        try {
            await account.deleteAccount();
            close();
        } catch (err) {
            showError("delete-error", err);
        }
    });

    account.onAccountChange(refresh);
    refresh();
}
