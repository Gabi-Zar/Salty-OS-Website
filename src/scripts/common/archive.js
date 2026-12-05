import { HEADER_SIZE, THEMES_MAX_SIZE, themeSize, prepareTheme } from "./themes-utils.js";
import { archiveIconAnimation } from "./icons.js";
import { showToast } from "./toast.js";

const badge = document.getElementById("archive-counter");
const themesSizeBarContainer = document.getElementById("themes-size-bar-container");
const themesSizeBar = document.getElementById("themes-size-bar");
const themesSizeText = document.getElementById("themes-size-text");
const i18n = document.getElementById("shared-i18n").dataset;

function load() {
    try {
        const themes = JSON.parse(localStorage.getItem("userThemes"));
        return Array.isArray(themes) ? themes : [];
    } catch {
        return [];
    }
}

export const userThemes = load();

const sizes = new WeakMap();
const listeners = new Set();

export async function sizeOfTheme(theme) {
    if (!sizes.has(theme)) sizes.set(theme, themeSize(await prepareTheme(theme)));
    return sizes.get(theme);
}

export function packSize() {
    return userThemes.reduce((total, theme) => total + (sizes.get(theme) ?? 0), HEADER_SIZE);
}

function saveUserThemes() {
    try {
        localStorage.setItem("userThemes", JSON.stringify(userThemes));
        return true;
    } catch (err) {
        console.error(err);
        return false;
    }
}

function render() {
    const size = packSize();
    badge.textContent = userThemes.length;
    badge.classList.toggle("hidden", userThemes.length === 0);
    themesSizeText.innerText = `${(size / 1024).toFixed(1)} / ${THEMES_MAX_SIZE / 1024} KiB`;
    themesSizeBar.style.width = `${(size / THEMES_MAX_SIZE) * 100}%`;
}

function changed() {
    render();
    for (const listener of listeners) listener();
}

export function onPackChange(listener) {
    listeners.add(listener);
}

export async function initPack() {
    await Promise.all(userThemes.map((theme) => sizeOfTheme(theme).catch((err) => console.error(`Theme "${theme?.name}" is unreadable`, err))));
    changed();
}

function flashFull() {
    themesSizeBar.classList.add("full");
    themesSizeBarContainer.classList.add("full");
    themesSizeText.classList.add("full");
    setTimeout(() => {
        themesSizeBar.classList.remove("full");
        themesSizeBarContainer.classList.remove("full");
        themesSizeText.classList.remove("full");
    }, 300);
    showToast(i18n.full);
}

function playArchiveIcon() {
    archiveIconAnimation.setDirection(1);
    archiveIconAnimation.play();
    setTimeout(() => {
        archiveIconAnimation.setDirection(-1);
        archiveIconAnimation.play();
    }, 200);
}

export async function addToPack(theme) {
    const size = await sizeOfTheme(theme);
    if (packSize() + size > THEMES_MAX_SIZE) {
        flashFull();
        return "full";
    }

    userThemes.push(theme);
    if (!saveUserThemes()) {
        userThemes.pop();
        return "error";
    }
    playArchiveIcon();
    changed();
    return "added";
}

export function removeFromPack(index) {
    userThemes.splice(index, 1);
    saveUserThemes();
    changed();
}

export function moveInPack(from, to) {
    if (from === to || to < 0 || to >= userThemes.length) return;
    userThemes.splice(to, 0, ...userThemes.splice(from, 1));
    saveUserThemes();
    changed();
}

export function clearPack() {
    userThemes.length = 0;
    saveUserThemes();
    changed();
}
