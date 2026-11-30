import Simulator from "../../simulator/simulator.js"
import { simulateAllChambers, exitPickMode } from "../../main.js";

const tensionSlider = document.getElementById("tension");
const tensionReadout = document.getElementById("tension-readout");

// Close enough to the middle of the slider counts as normal tension
const normalZone = 8;

function describeTension(value) {
    if (value < -66) {
        return "Counter-rotating";
    } else if (value < -normalZone) {
        return "Light";
    } else if (value <= normalZone) {
        return "Normal";
    } else if (value <= 66) {
        return "Firm";
    }
    return "Heavy";
}

function setTensionFromSlider() {
    let value = Number(tensionSlider.value);
    if (Math.abs(value) <= normalZone) {
        value = 0;
    }
    Simulator.setTensionLevel(value / 100);
    tensionReadout.textContent = describeTension(value);
}

/**
 * Put the on-screen tension controls back to normal tension
 */
export function resetTensionControls() {
    tensionSlider.value = 0;
    Simulator.releaseTensionKeys();
    setTensionFromSlider();
}

/**
 * Make a button act like holding down tension keys for as long as it is pressed
 */
function registerHoldButton(button, keys) {
    const setHeld = held => {
        button.classList.toggle("held", held);
        keys.forEach(key => Simulator.setTensionKey(key, held));
    };
    button.addEventListener("pointerdown", event => {
        // Keep receiving this finger even if it slides off the button
        button.setPointerCapture(event.pointerId);
        setHeld(true);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => {
        button.addEventListener(type, () => setHeld(false));
    });
    button.addEventListener("contextmenu", event => event.preventDefault());
    // Space and Enter work too, for keyboard users
    button.addEventListener("keydown", event => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
            setHeld(true);
        }
    });
    button.addEventListener("keyup", event => {
        if (event.key === " " || event.key === "Enter") {
            setHeld(false);
        }
    });
    button.addEventListener("blur", () => setHeld(false));
}

export function registerSimulatorInputs() {
    document.getElementById("mode-build").addEventListener("click", () => {
        exitPickMode();
    });
    document.getElementById("mode-pick").addEventListener("click", () => {
        simulateAllChambers();
    });

    tensionSlider.addEventListener("input", setTensionFromSlider);
    tensionSlider.addEventListener("change", () => {
        // Settle on the middle mark when let go near it
        if (Math.abs(Number(tensionSlider.value)) <= normalZone) {
            tensionSlider.value = 0;
        }
    });
    document.getElementById("tension-reset").addEventListener("click", resetTensionControls);
    registerHoldButton(document.getElementById("ease-off"), ["s"]);
    registerHoldButton(document.getElementById("counter-rotate"), ["a", "s"]);

    const difficultySelect = document.getElementById("difficulty");
    for (let i=0; i<=10; i++) {
        let opt = document.createElement("option");
        opt.text = i == 0 ? "0 (loosest, easiest)" : (i == 10 ? "10 (tightest, hardest)" : i);
        opt.value = i;
        difficultySelect.add(opt);
    }
    difficultySelect.value = Simulator.getDifficultyLevel();

    difficultySelect.addEventListener("change", () => {
        Simulator.setDifficultyLevelAndReload(difficultySelect.value);
    });
    document.getElementById("restart-simulator").addEventListener("click", () => {
        Simulator.setDifficultyLevelAndReload(Simulator.getDifficultyLevel());
    });
}
