const KEY = "key";
const PENDING = "keyPending";
const PSEUDO = "pseudo";

function read(name) {
    try {
        return sessionStorage.getItem(name);
    } catch {
        return null;
    }
}

function write(name, value) {
    try {
        if (value === null) sessionStorage.removeItem(name);
        else sessionStorage.setItem(name, value);
    } catch {}
}

export class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

async function request(method, path, { body, key } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers.Authorization = `Bearer ${key}`;

    let res;
    try {
        res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch {
        throw new ApiError(0, "Network error");
    }

    if (!res.ok) {
        let message = res.statusText;
        try {
            message = (await res.json()).message ?? message;
        } catch {}
        throw new ApiError(res.status, message);
    }
    return res.status === 204 ? null : res.json();
}

const changes = new EventTarget();
export const onAccountChange = (listener) => changes.addEventListener("change", listener);
const notify = () => changes.dispatchEvent(new Event("change"));

export const getKey = () => read(KEY);
export const getPseudo = () => read(PSEUDO);
export const isKeyPending = () => read(PENDING) === "1";
export const isSignedIn = () => Boolean(getKey()) && !isKeyPending();

export function confirmKeySaved() {
    write(PENDING, null);
    notify();
}

export function signOut() {
    write(KEY, null);
    write(PENDING, null);
    write(PSEUDO, null);
    notify();
}

export async function createAccount(pseudo) {
    const account = await request("POST", "/create-account", { body: { pseudo } });
    write(KEY, account.key);
    write(PENDING, "1");
    write(PSEUDO, account.pseudo);
    notify();
    return account;
}

export async function signIn(key) {
    const { pseudo } = await request("GET", "/me", { key });
    write(KEY, key);
    write(PENDING, null);
    write(PSEUDO, pseudo);
    notify();
    return pseudo;
}

async function authenticated(method, path, options) {
    try {
        return await request(method, path, { ...options, key: getKey() });
    } catch (err) {
        if (err.status === 401) signOut();
        throw err;
    }
}

export async function fetchMe() {
    const me = await authenticated("GET", "/me");
    write(PSEUDO, me.pseudo);
    return me;
}
export const fetchMyThemes = () => authenticated("GET", "/my-themes");
export const deleteTheme = (id) => authenticated("DELETE", `/themes/${encodeURIComponent(id)}`);
export const deleteAccount = async () => {
    await authenticated("DELETE", "/account");
    signOut();
};
