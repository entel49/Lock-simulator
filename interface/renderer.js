import * as Colors from "./colors.js";

const canvas = document.getElementById("cl");
const ctx = canvas.getContext("2d");
export const chamberHeightToWidthRatio = 4;
const chamberPaddingRatio = .15
// % of chamber height that one unit of pin height takes up
// 20 units per chamber
const pinUnitHeightRatio = .05;
const outlineWidth = 5;
const pinPaddingX = 0;
const pinPaddingY = 2;

// Where the row of chambers was last drawn. The chambers are centred on the
// canvas, so hit testing needs to know where the first one starts.
let lastLayout = { offsetX: 0, chamberWidth: 1 };


// We do a lot of bounds checking, this is just convenience
Object.defineProperty(DOMRect.prototype, 'contains', {
    value: function (x, y) {
        return this.x <= x && this.y <= y &&
            x <= this.x + this.width && y <= this.y + this.height;
    }
});

export function getChamberWidth(innerWidth) {
    const outerWidth = innerWidth / (1 - chamberPaddingRatio);
    return {innerWidth, outerWidth};
}

function drawChamber(chamber, chamberNum, chamberWidth, chamberHeight, offsetX = 0) {
    const colors = Colors.palette();
    let paddingSize = chamberWidth * chamberPaddingRatio;
    let x = offsetX + chamberNum * chamberWidth + paddingSize;
    let y = 0;
    let h = chamberHeight;
    let chamberStartX = x - paddingSize;
    let coreHeight = chamberHeight / 2;

    const innerWidth = chamberWidth - (paddingSize * 2);
    const w = innerWidth;

    // chamber.getCorePoints(w, chamberWidth, chamberHeight/2);
    // chamber.getBiblePoints();

    ctx.fillStyle = colors.cavity;

    ctx.beginPath();
    chamber.getCorePoints(w, chamberWidth, chamberHeight / 2)
        .map(p => {
            p.x = p.x + chamberStartX;
            p.y = p.y + y;
            return p;
        })
        .forEach(p => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    chamber.getBiblePoints(w, chamberWidth, chamberHeight / 2)
        .map(p => {
            p.x = p.x + chamberStartX;
            p.y = p.y + y + coreHeight + 2;
            return p;
        })
        .forEach(p => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.fill();

    if (chamber.highlighted) {
        ctx.strokeStyle = colors.highlight;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(chamberStartX + 3, y + 3, chamberWidth - 6, h - 6);
        ctx.setLineDash([]);
    }

    let currentHeight = 0;
    chamber.pinStack.forEach((pin, pinIdx) => {
        let pinHeight = pin.pinHeight * chamberHeight * pinUnitHeightRatio;
        drawPinPath(pin, x + pinPaddingX, currentHeight + pinPaddingY, w - pinPaddingX * 2, pinHeight - pinPaddingY);
        ctx.fillStyle = Colors.pinColor(pinIdx);
        ctx.fill();
        if (pin.highlighted) {
            ctx.strokeStyle = colors.highlight;
            ctx.lineWidth = outlineWidth;
            ctx.stroke();
        }
        currentHeight += pinHeight;
    });

    ctx.lineWidth = outlineWidth;
    chamber.lastRenderMetadata = new DOMRect(x, y, w, h);
}

// Pin is an array of points normalized to 1x1 rect
// Origin starting at bottom left corner
// will be rescaled to w by h rect at (x, y)
function drawPin(pin, x, y, w, h, updateLastRenderMetadata = true) {
    drawPinPath(pin, x, y, w, h, updateLastRenderMetadata);
    ctx.fill();
}

function drawPinPoints(pin, x, y, w, h) {
    pin.points.forEach(point => {
        let px = point.x * w + x;
        let py = point.y * h + y;
        let path = new Path2D();
        // Keep the handles the same size on screen however the canvas is scaled
        const size = 5 * canvasScale();
        path.rect(px - size, py - size, size * 2, size * 2);
        point.lastRenderMetadata = path;
    });
}

function drawPinPath(pin, x, y, w, h, updateLastRenderMetadata = true) {
    ctx.moveTo(x, y);
    ctx.beginPath();
    pin.points.forEach(point => {
        let px = point.x * w + x;
        let py = point.y * h + y;
        ctx.lineTo(px, py);
    });
    ctx.closePath();
    if (updateLastRenderMetadata) {
        pin.lastRenderMetadata = new DOMRect(x, y, w, h);
    }
}

// Coordinates use bottom left as origin for ease of use
function findPinUnderCoordinates(chambers, x, y) {
    console.debug("Searching chambers ", chambers, "for coordinates", x, y);

    if (chambers.length == 0) {
        return {};
    }

    const chamberIdx = Math.floor((x - lastLayout.offsetX) / lastLayout.chamberWidth);
    const chamber = chambers[chamberIdx];

    if (!chamber) {
        return {};
    }

    let pinIdx = 0;
    let foundPin;
    for (let pin of chamber.pinStack) {
        let pinRect = pin.lastRenderMetadata;
        if (pinRect.contains(x, y)) {
            console.debug("Found match, pinrect", pinRect, "does contain", x, y, "from pin", pin);
            foundPin = pin;
            break;
        }
        pinIdx++;
    }

    console.debug("Found match", foundPin, "pin", pinIdx);

    return {chamber, pin:foundPin, pinIdx, chamberIdx};
}

function redrawChambers(chambers) {
    const colors = Colors.palette();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (chambers.length == 0) {
        return;
    }

    let chamberWidth = canvas.width / chambers.length;
    const chamberHeight = Math.min(chamberWidth * chamberHeightToWidthRatio, canvas.height);
    chamberWidth = chamberHeight / chamberHeightToWidthRatio;
    const offsetX = Math.max(0, (canvas.width - chamberWidth * chambers.length) / 2);
    lastLayout = { offsetX, chamberWidth };

    // The plug (core) is the lower block and the housing (bible) is the upper block
    let coreHeight = chamberHeight / 2;
    ctx.fillStyle = colors.core;
    ctx.fillRect(0, 0, canvas.width, coreHeight);
    ctx.fillStyle = colors.bible;
    ctx.fillRect(0, coreHeight, canvas.width, canvas.height - coreHeight);

    let chamberNum = 0;
    chambers.forEach(chamber => {
        drawChamber(chamber, chamberNum++, chamberWidth, chamberHeight, offsetX);
    });

    // Draw shear line on top so it stays visible across the pins
    ctx.strokeStyle = colors.shearLine;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(0, coreHeight + 1);
    ctx.lineTo(canvas.width, coreHeight + 1);
    ctx.stroke();
    ctx.setLineDash([]);
}

// The canvas is drawn at a higher resolution than it is shown at (see setCanvasSize in main.js).
// This is how many canvas pixels there are per pixel on screen.
function canvasScale() {
    const canvasBounds = canvas.getBoundingClientRect();
    return canvasBounds.width ? canvas.width / canvasBounds.width : 1;
}

// Convert a position on screen to canvas coordinates, with the origin at the bottom left
function screenToCanvas(x, y) {
    const canvasBounds = canvas.getBoundingClientRect();
    const scale = canvasScale();
    return [(x - canvasBounds.left) * scale, (canvasBounds.height - (y - canvasBounds.top)) * scale];
}

export {redrawChambers, drawPin, drawPinPoints, drawChamber, findPinUnderCoordinates, screenToCanvas, canvasScale};