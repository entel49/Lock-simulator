import UrlManager from "./interface/urlmanager.js";
import {Chamber, MillingType} from "./models/chamber.js";
import {Pin} from "./models/pin.js";
import PinFactory from "./models/pinfactory.js";
import {redrawChambers, findPinUnderCoordinates, drawPin, chamberHeightToWidthRatio, screenToCanvas, canvasScale} from "./interface/renderer.js";
import PinEditor from "./interface/pineditor.js";
import PinTypes from "./data/pintypes.js";
import Simulator from "./simulator/simulator.js";
import { registerAllListeners } from "./interface/inputs/inputs.js";
import { resetTensionControls } from "./interface/inputs/simulatorinputs.js";
import * as Colors from "./interface/colors.js";

const canvas = document.getElementById("cl");
const ctx = canvas.getContext("2d");
const selectedPinHeight = document.getElementById("pin-height");
const addPinTypeSelect = document.getElementById("pin-type");
const millingTypeSelect = document.getElementById("milling-type");
const plannerOpts = document.getElementById("planner-options");
const simulatorControls = document.getElementById("simulator-controls");
const header = document.querySelector("header.top");
const hint = document.getElementById("hint");
const legend = document.querySelector(".legend");
const emptyState = document.getElementById("empty-state");
const modeBuildBtn = document.getElementById("mode-build");
const modePickBtn = document.getElementById("mode-pick");

// The physics is tuned for chambers about this many canvas pixels wide.
// The canvas is drawn at whatever resolution gives chambers that size and then
// scaled to fit the screen, so picking feels the same on a phone as on a big monitor.
const referenceChamberWidth = 144;
const maxCanvasScale = 4;
let lastCanvasCssWidth = 0;
let lastChamberCount = 0;

// "build" (lay out the lock), "pick" (simulator running) or "edit" (pin shape editor)
let mode = "build";

let chambers;
let selectedChamber, selectedPin;

let mouseDownX, mouseDownY;
let dragging = false;

let savedPinType;
let savedMillingType;

export function setChambers(newChambers) {
    chambers = newChambers;
    redraw();
}

export function addChamber(chamber) {
    const idx = chambers.push(chamber) - 1;
    chamber.chambers = chambers;
    chamber.chamberIdx = idx;
    return chamber;
}

export function deleteChamber(chamberIdx) {
    let chamber = chambers[chamberIdx];
    chambers.splice(chamberIdx, 1);
    for (let i=0; i<chambers.length; i++) {
        chambers[i].chamberIdx = i;
    }

    if (selectedChamber == chamber) {
        resetPinSelection();
    }
    redraw();
    updateUrl();
}

export function setChamberMillingType(chamber, millingType) {
    chamber.millingType = millingType;
    redraw();
    updateUrl();
}

export function getSelectedChamber() {
    return selectedChamber;
}

export function getSelectedPin() {
    return selectedPin;
}

function setCanvasSize() {
    const width = Math.floor(canvas.parentElement.clientWidth);
    if (!width) {
        return;
    }
    const simulatorOpen = Simulator.isOpen();
    if (simulatorOpen && width === lastCanvasCssWidth) {
        // Phones fire resize when the address bar slides in and out.
        // Resizing the canvas would shift the physics, so keep it steady while picking.
        return;
    }

    let height;
    if (mode === "pick") {
        // Fit the lock and the tension controls on one screen so there is no scrolling while picking
        const otherContent = header.offsetHeight + hint.offsetHeight + legend.offsetHeight
            + simulatorControls.offsetHeight + 70;
        const neededForChambers = Math.ceil(width / Math.max(1, chambers.length) * chamberHeightToWidthRatio);
        height = Math.max(240, Math.min(window.innerHeight - otherContent, neededForChambers, 640));
    } else {
        height = Math.max(260, Math.min(Math.round(window.innerHeight * .46), 520));
    }

    lastCanvasCssWidth = width;
    lastChamberCount = chambers.length;
    const chamberWidthOnScreen = Math.min(width / Math.max(1, chambers.length), height / chamberHeightToWidthRatio);
    const scale = Math.max(1, Math.min(maxCanvasScale, referenceChamberWidth / chamberWidthOnScreen));
    canvas.style.height = height + "px";
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    // Having pin points use bottom left origin and canvas use top left origin is annoying
    // Just use bottom left origin for everything
    ctx.transform(1, 0, 0, -1, 0, canvas.height)
    console.debug("resizing");
    redraw();
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.redraw();
    }
    if (simulatorOpen) {
        // The lock was laid out again at the new size (for example after rotating the phone), so restart the simulation to match
        Simulator.setDifficultyLevelAndReload(Simulator.getDifficultyLevel());
    }
}

/**
 * Keep the page in step with what is going on: which mode we're in, what is selected,
 * and a one-line hint about what to do next.
 */
function updateUi() {
    document.body.dataset.mode = mode;
    const selection = selectedPin ? "pin" : (selectedChamber ? "chamber" : "none");
    document.body.dataset.selection = selection;

    const isEmpty = !chambers || chambers.length == 0;
    emptyState.hidden = !(isEmpty && mode === "build");
    modeBuildBtn.setAttribute("aria-pressed", mode !== "pick");
    modePickBtn.setAttribute("aria-pressed", mode === "pick");
    modePickBtn.disabled = isEmpty;

    document.getElementById("pin-group-title").textContent = selectedPin ? "Selected pin" : "New pin";
    document.getElementById("chamber-group-title").textContent = selectedChamber ? "Selected chamber" : "New chamber";
    document.getElementById("add-pin").textContent = selectedChamber ? "Add to chamber" : "Add pin";

    let hintText;
    if (mode === "pick") {
        hintText = "Lift each key pin until its stack splits where the two blocks meet. When all of them have, the plug slides right and the lock is open.";
    } else if (mode === "edit") {
        hintText = "Drag a square to move that point. Tap an edge to add a point. Tap outside the pin when you're done.";
    } else if (isEmpty) {
        hintText = "";
    } else if (selectedPin) {
        hintText = "Pin selected. Tap another pin to swap them, or tap a chamber to move it there.";
    } else if (selectedChamber) {
        hintText = "Chamber selected. Tap another chamber to swap them.";
    } else {
        hintText = "Tap a pin or a chamber to select it. Drag a pin to move it. Switch to Pick to try opening the lock.";
    }
    hint.textContent = hintText;
}

window.addEventListener("resize", setCanvasSize);
window.addEventListener("load", setCanvasSize);
Colors.onThemeChange(() => {
    redraw();
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.redraw();
    }
});

export function handleReset() {
    resetPinSelection();
    PinEditor.closePinEditor();
    chambers = [];
    redraw();
    updateUrl();
}

function selectPin(pin) {
    resetPinSelection();
    pin.highlighted = true;
    selectChamber(pin.chamber);
    selectedPin = pin;
    savedPinType = addPinTypeSelect.value;
    console.log("Saving pin type", savedPinType);
    if (pin.pinTypeOptionValue) {
        addPinTypeSelect.value = pin.pinTypeOptionValue;
    } else {
        addPinTypeSelect.value = null;
    }

    let elements = document.getElementsByClassName("pin-specific-btn");
    for (let i=0; i<elements.length; i++) {
        elements.item(i).removeAttribute("disabled");
    }
}

function selectChamber(chamber, highlighted = false) {
    savedMillingType = millingTypeSelect.value;
    console.log("Selecting chamber", chamber);
    selectedChamber = chamber;
    selectedChamber.highlighted = highlighted;
    millingTypeSelect.value = chamber.millingType;

    let elements = document.getElementsByClassName("chamber-specific-btn");
    for (let i=0; i<elements.length; i++) {
        elements.item(i).removeAttribute("disabled");
    }
}

function resetChamberSelection() {
    console.log("Resetting chamber selection");
    if (!selectedChamber) {
        return;
    }

    selectedChamber.highlighted = false;
    selectedChamber = null;
    millingTypeSelect.value = savedMillingType;

    let elements = document.getElementsByClassName("chamber-specific-btn");
    for (let i=0; i<elements.length; i++) {
        elements.item(i).setAttribute("disabled", true);
    }
}

function resetPinSelection() {
    resetChamberSelection();

    if (!selectedPin) {
        return;
    }

    addPinTypeSelect.value = savedPinType;
    if (selectedPin) {
        selectedPin.highlighted = false;
    } 
    selectedPin = null;
    let elements = document.getElementsByClassName("pin-specific-btn");
    for (let i=0; i<elements.length; i++) {
        elements.item(i).setAttribute("disabled", true);
    }
    selectedPinHeight.textContent = "n/a";
}

function handleClick(event) {
    if (Simulator.isOpen()) {
        console.log("ignoring click because simulator is open");
        return;
    }
    console.debug("click");
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.handleClick(event);
        return;
    }

    const [mouseX, mouseY] = screenToCanvas(event.clientX, event.clientY);
    let { chamber, pin } = findPinUnderCoordinates(chambers, mouseX, mouseY);

    if (event.altKey) {
        // delete whatever's being clicked
        if (pin) {
            deletePin(pin);
            return;
        } else if (chamber) {
            deleteChamber(chamber.chamberIdx);
            return;
        }
    }

    if (pin) {
        if (selectedPin) {
            if (selectedPin != pin) {
                Pin.swap(pin, selectedPin);
            }
            resetPinSelection();
            redraw();
            updateUrl();
            return;
        }

        selectPin(pin);
        redraw();
    } else if (chamber) {
        if (selectedPin) {
            selectedPin.moveToChamber(chamber);
            resetPinSelection();
            redraw();
            updateUrl();
        } else if (selectedChamber) {
            // Swap the entire selected chamber for the new chamber
            Chamber.swap(chamber, selectedChamber);
            resetPinSelection();
            redraw();
            updateUrl();
        } else {
            selectChamber(chamber, true);
            redraw();
        }
    } else {
        resetPinSelection();
        redraw();
    }

    if (selectedPin) {
        selectedPinHeight.textContent = selectedPin.pinHeight;
    }
}

canvas.addEventListener("click", event => {
    handleClick(event);
});

function deletePin(pin) {
    if (pin) {
        console.log("Deleting", pin);
        pin.chamber.removePin(pin.pinIdx);

        resetPinSelection();
        redraw();
        updateUrl();
        return;
    }
}

let mouseDown = false;
canvas.addEventListener("mousemove", event => {
    if (Simulator.isOpen()) {
        return;
    }
    if (PinEditor.isPinEditorOpen()) {
        if (mouseDown) {
            PinEditor.handleMouseDrag(event);
        } else {
            PinEditor.handleMouseMove(event);
        }
    } else {
        if (mouseDown) {
            handleMouseDrag(event);
        }
    }
});

canvas.addEventListener("touchmove", event => {
    if (event.touches.length == 1) {
        event = shimTouchEvent(event);
    }
    if (Simulator.isOpen()) {
        return;
    }
    if (PinEditor.isPinEditorOpen()) {
            PinEditor.handleMouseDrag(event);
    } else {
        handleMouseDrag(event);
    }
});

function handleMouseDrag(event) {
    if (dragging && selectedPin) {
        event.preventDefault();
        const [mouseX, mouseY] = screenToCanvas(event.clientX, event.clientY);
        redraw();
        ctx.fillStyle = Colors.palette().dragGhost;
        const ghostWidth = 50 * canvasScale();
        drawPin(selectedPin, mouseX - ghostWidth / 2, mouseY, ghostWidth, ghostWidth * selectedPin.pinHeight / chamberHeightToWidthRatio, false);
    } else if (!dragging) {
        console.log("Starting dragging");
        // Make sure clicks don't register as drags
        if (Math.max(Math.abs(event.clientX - mouseDownX), Math.abs(event.clientY - mouseDownY)) > 10) {
            // Autoselect pin under mouse when a drag event starts
            resetPinSelection();
            handleClick(event);
            if (selectedPin) {
                event.preventDefault();
            }
            dragging = true;
        }
    }
}

canvas.addEventListener("mousedown", event => {
    handleMouseDown(event);
});
canvas.addEventListener("touchstart", event => {
    if (event.touches.length == 1) {
        handleMouseDown(shimTouchEvent(event));
    }
});
function handleMouseDown(event) {
    event.preventDefault();
    if (Simulator.isOpen()) {
        return;
    }
    mouseDown = true;
    mouseDownX = event.clientX;
    mouseDownY = event.clientY;
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.handleMouseDown(event);
    }
}

canvas.addEventListener("mouseup", event => {
    handleMouseUp(event);
});
canvas.addEventListener("touchend", event => {
    if (event.touches.length == 0 && event.changedTouches.length == 1) {
        event = shimTouchEvent(event);
        handleMouseUp(event);
        handleClick(event);
    }
});
function handleMouseUp(event) {
    event.preventDefault();
    if (Simulator.isOpen()) {
        return;
    }
    mouseDown = false;
    dragging = false;
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.handleMouseUp(event);
    }
}

document.getElementById("edit-pin").addEventListener("click", () => {
    if (selectedPin && !PinEditor.isPinEditorOpen()) {
        // Convert pin to raw pin for editing
        const rawPin = selectedPin.asRawPin();
        selectedChamber.replacePin(selectedPin.pinIdx, rawPin);
        selectPin(rawPin);
        plannerOpts.setAttribute("hidden", true);
        mode = "edit";
        updateUi();
        PinEditor.openPinEditor(selectedPin, onPinEditorExit);
        updateUrl();
    } else if (PinEditor.isPinEditorOpen()) {
        PinEditor.closePinEditor();
    }
});

document.getElementById("delete-pin").addEventListener("click", () => deletePin(selectedPin));

document.getElementById("increase-pin-height").addEventListener("click", () => {
    if (selectedPin && !PinEditor.isPinEditorOpen()) {
        setSelectedPinHeight(selectedPin.pinHeight + 1);
        redraw();
        updateUrl();
    }
});

document.getElementById("decrease-pin-height").addEventListener("click", () => {
    if (selectedPin && !PinEditor.isPinEditorOpen()) {
        setSelectedPinHeight(selectedPin.pinHeight - 1);
        redraw();
        updateUrl();
    }
});

document.getElementById("mirrored-editor").addEventListener("change", event => {
    PinEditor.setMirroredEditor(event.target.checked);
});

document.getElementById("close-pin-editor").addEventListener("click", event => {
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.closePinEditor();
    }
});

document.getElementById("export-pin").addEventListener("click", () => {
    if (selectedPin) {
        document.getElementById("pin-def").value = selectedPin.serialize();
    }
});

document.getElementById("import-pin").addEventListener("click", () => {
    const newPin = PinFactory.deserialize(document.getElementById("pin-def").value);
    let chamber;
    if (selectedChamber) {
        chamber = selectedChamber;
    } else {
        chamber = addChamber(new Chamber([]));
    }
    chamber.addPin(newPin);
    redraw();
    updateUrl();
});

document.getElementById("add-pin").addEventListener("click", () => {
    let pinTypeName = addPinTypeSelect.value;
    let pin = PinFactory.fromClass(pinTypeName);
    if (selectedChamber) {
        selectedChamber.addPin(pin);
    } else {
        let chamberToAdd = null;
        for (let i=0; i<chambers.length && chamberToAdd == null; i++) {
            if (chambers[i].pinStack.length <= 1) {
                chamberToAdd = chambers[i];
            }
        }
        if (chamberToAdd == null) {
            chamberToAdd = new Chamber();
            addChamber(chamberToAdd);
        }
        chamberToAdd.addPin(pin);
    }
    redraw();
    updateUrl();
});

export function setPinType(pin, pinType) {
    console.log("Replacing pin", pin, "with type", pinType);
    const newPin = PinFactory.fromClass(pinType);
    newPin.setHeight(pin.pinHeight);
    pin.chamber.replacePin(pin.pinIdx, newPin);
    if (pin == selectedPin) {
        selectPin(newPin);
    }
    redraw();
    updateUrl();
}

function onPinEditorExit() {
    mode = "build";
    plannerOpts.removeAttribute("hidden");
    redraw();
    if (selectedPin) {
        document.getElementById("edit-pin").removeAttribute("disabled");
    }
}

export function redraw() {
    if (chambers && chambers.length !== lastChamberCount && !Simulator.isOpen() && lastCanvasCssWidth) {
        // More or fewer chambers changes how big each one is drawn, so pick the canvas resolution again.
        // setCanvasSize redraws when it is done.
        setCanvasSize();
        return;
    }
    redrawChambers(chambers);
    updateUi();
}

export function updateUrl() {
    UrlManager.updateUrlParams(chambers);
}

export function setSelectedPinHeight(pinHeight) {
    selectedPin.setHeight(pinHeight).points;
    selectedPinHeight.textContent = pinHeight;
}

function enterPickMode(chambersToPick) {
    if (!chambersToPick || chambersToPick.length == 0 || Simulator.isOpen()) {
        return;
    }
    if (PinEditor.isPinEditorOpen()) {
        PinEditor.closePinEditor();
    }
    resetPinSelection();
    mode = "pick";
    plannerOpts.setAttribute("hidden", true);
    simulatorControls.removeAttribute("hidden");
    resetTensionControls();
    updateUi();
    // Lay the lock out at its picking size before the simulator reads the positions
    setCanvasSize();

    Simulator.openSimulator(chambersToPick, () => {
        mode = "build";
        plannerOpts.removeAttribute("hidden");
        simulatorControls.setAttribute("hidden", true);
        resetPinSelection();
        setCanvasSize();
    });
}

export function exitPickMode() {
    if (Simulator.isOpen()) {
        Simulator.closeSimulator();
    }
}

export function simulateSelectedChamber() {
    if (selectedChamber) {
        enterPickMode([selectedChamber]);
    }
}

export function simulateAllChambers() {
    enterPickMode(chambers);
}

/**
 * Replace the lock with a ready-made one so there is something to pick straight away.
 */
export function loadSampleLock(driverTypes) {
    const keyPinHeights = [5, 8, 4, 7, 6];
    handleReset();
    keyPinHeights.forEach((keyPinHeight, i) => {
        const chamber = addChamber(new Chamber([]));
        chamber.addPin(PinFactory.keyPin(keyPinHeight));
        chamber.addPin(PinFactory.fromClass(driverTypes[i % driverTypes.length], 7));
    });
    redraw();
    updateUrl();
}

// Pick one of the touches as the clientX and clientY to use
// We don't support multitouch
function shimTouchEvent(event) {
    if (event.touches.length > 0) {
        event.clientX = event.touches[0].clientX;
        event.clientY = event.touches[0].clientY;
    } else if (event.changedTouches.length > 0) {
        event.clientX = event.changedTouches[0].clientX;
        event.clientY = event.changedTouches[0].clientY;
    }
    return event;
}

chambers = UrlManager.loadFromUrlParams();
UrlManager.updateUrlParams(chambers);
redraw();

// Populate pintype options from our json data
Object.entries(PinTypes)
    .forEach(entry => {
        let opt = document.createElement("option");
        opt.text = entry[1].displayName;
        opt.value = entry[0];
        addPinTypeSelect.add(opt);
    });
Object.entries(MillingType)
    .forEach(entry => {
        let opt = document.createElement("option");
        opt.text = entry[0];
        opt.value = entry[1];
        millingTypeSelect.add(opt);
    });

savedPinType = addPinTypeSelect.value;
savedMillingType = millingTypeSelect.value;

registerAllListeners();

export {chambers};