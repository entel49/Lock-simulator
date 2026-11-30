// Canvas colours. They follow the device's light or dark setting so the lock
// drawing matches the rest of the page (see style.css for the page colours).
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

const light = {
    cavity: "#f3f5f8",
    core: "#9aa9bd",
    bible: "#c9d1dc",
    highlight: "#3b5bdb",
    keyPin: "#e3a21a",
    driverPin: "#2a9d8f",
    pinOutline: "rgba(20, 24, 31, .35)",
    shearLine: "#e03131",
    dragGhost: "rgba(59, 91, 219, .45)",
    editorFrame: "#c9d1dc",
    editorPaper: "#ffffff",
    editorSelected: "#14181f"
};

const dark = {
    cavity: "#0f1115",
    core: "#55657c",
    bible: "#343d4b",
    highlight: "#8da2fb",
    keyPin: "#f0b429",
    driverPin: "#3dbfae",
    pinOutline: "rgba(0, 0, 0, .5)",
    shearLine: "#ff6b6b",
    dragGhost: "rgba(141, 162, 251, .5)",
    editorFrame: "#343d4b",
    editorPaper: "#1b1f27",
    editorSelected: "#ffffff"
};

export function palette() {
    return darkQuery.matches ? dark : light;
}

export function onThemeChange(callback) {
    darkQuery.addEventListener("change", callback);
}

// The first pin in a stack sits on the key, so it is the key pin.
export function pinColor(pinIdx) {
    return pinIdx === 0 ? palette().keyPin : palette().driverPin;
}
