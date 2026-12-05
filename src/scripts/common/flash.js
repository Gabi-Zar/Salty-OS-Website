function blockUnload(event) {
    event.preventDefault();
    event.returnValue = "";
}

export function createFlashOverlay() {
    const overlay = document.getElementById("flash-overlay");
    const fill = document.getElementById("flash-progress-fill");
    const percent = document.getElementById("flash-progress-percent");
    const close = document.getElementById("flash-progress-close");

    function setProgress(ratio) {
        const pct = Math.round(Math.min(1, Math.max(0, ratio || 0)) * 100);
        fill.style.width = `${pct}%`;
        percent.textContent = `${pct}%`;
    }

    function show() {
        overlay.classList.remove("hidden", "is-error");
        setProgress(0);
        window.addEventListener("beforeunload", blockUnload);
    }

    function hide() {
        overlay.classList.add("hidden");
        window.removeEventListener("beforeunload", blockUnload);
    }

    function error() {
        overlay.classList.add("is-error");
        window.removeEventListener("beforeunload", blockUnload);
    }

    close.onclick = hide;

    return { show, hide, error, setProgress };
}

export async function flashSteps(calculator, steps, setProgress) {
    const previous = calculator.device.logProgress;
    let shown = 0;
    const show = (ratio) => {
        shown = Math.max(shown, ratio);
        setProgress(shown);
    };

    try {
        const total = steps.reduce((n, s) => n + s.buffer.byteLength, 0) || 1;
        let before = 0;

        for (const step of steps) {
            const size = step.buffer.byteLength;

            let phase = 0;
            let last = 0;
            calculator.device.logProgress = (done, expected) => {
                if (done < last) phase = 1;
                last = done;
                const inStep = (phase + (expected ? done / expected : 0)) / 2;
                show((before + inStep * size) / total);
            };
            show(before / total);

            calculator.device.startAddress = step.address;
            await calculator.device.do_download(calculator.transferSize, step.buffer, false);

            before += size;
            show(before / total);
        }
    } finally {
        calculator.device.logProgress = previous;
    }
}
