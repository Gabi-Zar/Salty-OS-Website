const DEFAULT_DURATION = 3500;
const EXIT_DURATION = 300;

function getContainer() {
    let container = document.getElementById("toast-container");
    if (!container) {
        container = document.createElement("div");
        container.id = "toast-container";
        container.className = "toast-container";
        document.body.append(container);
    }
    return container;
}

export function showToast(message, duration = DEFAULT_DURATION) {
    const toast = document.createElement("div");
    toast.classList.add("toast");
    toast.textContent = message;
    getContainer().append(toast);

    let timer;
    function dismiss() {
        clearTimeout(timer);
        if (toast.classList.contains("is-leaving")) return;
        toast.classList.add("is-leaving");
        setTimeout(() => toast.remove(), EXIT_DURATION);
    }

    toast.addEventListener("click", dismiss);
    timer = setTimeout(dismiss, duration);
    return dismiss;
}
