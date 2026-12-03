
const canvas = document.getElementById("simulation");
const ctx = canvas.getContext("2d");

const controls = {
    n1: document.getElementById("n1"),
    n2: document.getElementById("n2"),
    n0: document.getElementById("n0"),
    angle: document.getElementById("angle"),
    offset: document.getElementById("offset"),
    diameter: document.getElementById("diameter"),
    wavelength: document.getElementById("wavelength")
};

const outputs = {
    n1: document.getElementById("n1Value"),
    n2: document.getElementById("n2Value"),
    n0: document.getElementById("n0Value"),
    angle: document.getElementById("angleValue"),
    offset: document.getElementById("offsetValue"),
    diameter: document.getElementById("diameterValue"),
    wavelength: document.getElementById("wavelengthValue")
};

const results = {
    critical: document.getElementById("critical"),
    internal: document.getElementById("internal"),
    na: document.getElementById("na"),
    acceptance: document.getElementById("acceptance"),
    incidence: document.getElementById("incidence"),
    diameter: document.getElementById("diameterResult"),
    wavelength: document.getElementById("wavelengthResult")
};

const statusBox = document.getElementById("statusIndicator");
const statusDescription = document.getElementById("statusDescription");

const defaults = {
    n1: 1.500,
    n2: 1.460,
    n0: 1.000,
    angle: 10,
    offset: 0,
    diameter: 0.10,
    wavelength: 650
};

let canvasWidth = 0;
let canvasHeight = 0;

function getParameters() {
    return {
        n1: Number(controls.n1.value),
        n2: Number(controls.n2.value),
        n0: Number(controls.n0.value),
        angle: Number(controls.angle.value),
        offset: Number(controls.offset.value),
        diameter: Number(controls.diameter.value),
        wavelength: Number(controls.wavelength.value)
    };
}

// Convert degrees to radians
function toRadians(degrees) {
    return degrees * Math.PI / 180;
}

// Convert radians to degrees
function toDegrees(radians) {
    return radians * 180 / Math.PI;
}

// Wavelength-dependent visible laser colour.
// This changes appearance, not the material's refractive index.
function laserColour(wavelength) {
    if (wavelength < 450) return "#876BFF";
    if (wavelength < 490) return "#35A5FF";
    if (wavelength < 520) return "#35F0C0";
    if (wavelength < 565) return "#75F05B";
    if (wavelength < 590) return "#E6EF45";
    if (wavelength < 625) return "#FFB23E";
    return "#FF525F";
}

// Resize canvas for sharp rendering
function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    canvasWidth = rect.width;
    canvasHeight = rect.height;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawSimulation();
}

// Calculate the physical behaviour of the ray
function calculatePhysics(p) {

    const n1 = p.n1;
    const n2 = p.n2;
    const n0 = p.n0;

    const angle0 = toRadians(p.angle);

    const validIndices = n1 > n2 && n2 > 0 && n0 > 0;

    const na = validIndices
        ? Math.sqrt(n1 * n1 - n2 * n2)
        : null;

    const critical = validIndices
        ? toDegrees(Math.asin(n2 / n1))
        : null;

    const acceptance = na !== null
        ? toDegrees(Math.asin(Math.min(1, na / n0)))
        : null;

    // Refraction at the entrance face
    const sinInternal = n0 * Math.sin(angle0) / n1;

    const canEnter = Math.abs(sinInternal) <= 1;

    const internal = canEnter
        ? Math.asin(sinInternal)
        : null;

    // At a parallel core-cladding boundary:
    // incidence angle is measured from the normal.
    const incidence = internal !== null
        ? Math.PI / 2 - Math.abs(internal)
        : null;

    const hasTIR = validIndices &&
        incidence !== null &&
        incidence > toRadians(critical) + 1e-10;

    return {
        validIndices,
        na,
        critical,
        acceptance,
        canEnter,
        internal,
        incidence,
        hasTIR
    };
}

// Update all displayed numbers
function updateResults(p, physics) {

    outputs.n1.textContent = p.n1.toFixed(3);
    outputs.n2.textContent = p.n2.toFixed(3);
    outputs.n0.textContent = p.n0.toFixed(3);
    outputs.angle.textContent = p.angle.toFixed(1) + "°";
    outputs.offset.textContent = p.offset.toFixed(2) + " mm";
    outputs.diameter.textContent = p.diameter.toFixed(2) + " mm";
    outputs.wavelength.textContent = p.wavelength + " nm";

    results.na.textContent = physics.na === null
        ? "N/A"
        : physics.na.toFixed(4);

    results.critical.textContent = physics.critical === null
        ? "N/A"
        : physics.critical.toFixed(2) + "°";

    results.acceptance.textContent = physics.acceptance === null
        ? "N/A"
        : physics.acceptance.toFixed(2) + "°";

    results.internal.textContent = physics.internal === null
        ? "No entry"
        : toDegrees(physics.internal).toFixed(2) + "°";

    results.incidence.textContent = physics.incidence === null
        ? "N/A"
        : toDegrees(physics.incidence).toFixed(2) + "°";

    results.diameter.textContent = p.diameter.toFixed(2) + " mm";
    results.wavelength.textContent = p.wavelength + " nm";

    if (!physics.validIndices) {
        setStatus(
            "INVALID INDICES",
            "For this step-index guiding model, the core index must be greater than the cladding index.",
            "invalid"
        );
    } else if (!physics.canEnter) {
        setStatus(
            "NO TRANSMISSION",
            "The incident angle produces total internal reflection at the entrance face. The ray cannot enter the core.",
            "invalid"
        );
    } else if (Math.abs(p.offset) >= p.diameter / 2) {
        setStatus(
            "OUTSIDE CORE",
            "The selected launch position is outside the core aperture.",
            "invalid"
        );
    } else if (physics.hasTIR) {
        setStatus(
            "TOTAL INTERNAL REFLECTION",
            "The incidence angle exceeds the critical angle. Light is guided inside the fibre.",
            "good"
        );
    } else {
        setStatus(
            "RADIATION / LEAKAGE",
            "The incidence angle is below the critical angle. Light refracts into the cladding instead of remaining guided.",
            "leaking"
        );
    }
}

function setStatus(title, description, type) {
    statusBox.textContent = title;
    statusBox.className = "status-indicator";

    if (type !== "good") {
        statusBox.classList.add(type);
    }

    statusDescription.textContent = description;
}

// Coordinate conversion
function drawSimulation() {

    if (!canvasWidth || !canvasHeight) return;

    const p = getParameters();
    const physics = calculatePhysics(p);

    updateResults(p, physics);

    const w = canvasWidth;
    const h = canvasHeight;

    ctx.clearRect(0, 0, w, h);

    // Background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b1526");
    bg.addColorStop(1, "#07101d");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = "rgba(120,160,210,0.07)";
    ctx.lineWidth = 1;

    for (let x = 0; x < w; x += 35) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }

    for (let y = 0; y < h; y += 35) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }

    const x0 = 125;
    const x1 = w - 45;
    const centerY = h / 2;

    const radius = p.diameter / 2;

    // Physical display scale: 500 pixels per millimetre
    const scaleY = 500;
    const coreHeight = radius * scaleY;
    const claddingHeight = (radius + 0.08) * scaleY;

    function screenY(y) {
        return centerY - y * scaleY;
    }

    // Fibre outer cladding
    const outerGradient = ctx.createLinearGradient(
        0, centerY - claddingHeight,
        0, centerY + claddingHeight
    );

    outerGradient.addColorStop(0, "#62728c");
    outerGradient.addColorStop(0.25, "#293d5c");
    outerGradient.addColorStop(0.5, "#405878");
    outerGradient.addColorStop(0.75, "#293d5c");
    outerGradient.addColorStop(1, "#71839e");

    ctx.fillStyle = outerGradient;
    ctx.fillRect(
        x0, centerY - claddingHeight,
        x1 - x0, claddingHeight * 2
    );

    // Core
    const coreGradient = ctx.createLinearGradient(
        0, centerY - coreHeight,
        0, centerY + coreHeight
    );

    coreGradient.addColorStop(0, "#163e69");
    coreGradient.addColorStop(0.45, "#10518a");
    coreGradient.addColorStop(1, "#0b2c50");

    ctx.fillStyle = coreGradient;
    ctx.fillRect(
        x0, centerY - coreHeight,
        x1 - x0, coreHeight * 2
    );

    // Core boundaries
    ctx.strokeStyle = "#75baff";
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.moveTo(x0, centerY - coreHeight);
    ctx.lineTo(x1, centerY - coreHeight);
    ctx.moveTo(x0, centerY + coreHeight);
    ctx.lineTo(x1, centerY + coreHeight);
    ctx.stroke();

    // Fibre labels
    ctx.font = "10px Segoe UI";
    ctx.fillStyle = "#d9eaff";
    ctx.fillText("CLADDING", x0 + 12, centerY - claddingHeight + 16);
    ctx.fillText("CORE", x0 + 12, centerY - 7);
    ctx.fillStyle = "#a5bddb";
    ctx.fillText("n₂ = " + p.n2.toFixed(3), x1 - 115, centerY - claddingHeight + 16);
    ctx.fillText("n₁ = " + p.n1.toFixed(3), x1 - 115, centerY + 18);

    // Laser source
    const laserX = 28;
    const laserY = centerY - p.offset * scaleY;

    ctx.save();
    ctx.shadowColor = laserColour(p.wavelength);
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#d5eaff";
    ctx.beginPath();
    ctx.arc(laserX, laserY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.font = "10px Segoe UI";
    ctx.fillStyle = "#9db2cf";
    ctx.fillText("LASER", laserX - 13, laserY + 23);

    // If ray enters the fibre, calculate its path
    if (
        physics.validIndices &&
        physics.canEnter &&
        Math.abs(p.offset) < radius
    ) {

        const colour = laserColour(p.wavelength);

        const dx = Math.cos(physics.internal);
        let dy = Math.sin(physics.internal);

        let x = 0;
        let y = p.offset;

        const segments = [];

        const MAX_BOUNCES = 100;
        let escaped = false;
        let escapeSegment = null;

        for (let i = 0; i < MAX_BOUNCES; i++) {

            if (Math.abs(dy) < 1e-10) {
                segments.push({
                    x1: x0 + x * (x1 - x0) / 12,
                    y1: screenY(y),
                    x2: x1,
                    y2: screenY(y)
                });
                break;
            }

            const boundary = dy > 0 ? radius : -radius;

            const distance = (boundary - y) / dy;

            const remaining = 12 - x;

            if (distance >= remaining) {

                const endY = y + dy * remaining;

                segments.push({
                    x1: x0 + x * (x1 - x0) / 12,
                    y1: screenY(y),
                    x2: x1,
                    y2: screenY(endY)
                });

                break;
            }

            const nextX = x + dx * distance;
            const nextY = boundary;

            const px1 = x0 + x * (x1 - x0) / 12;
            const px2 = x0 + nextX * (x1 - x0) / 12;

            segments.push({
                x1: px1,
                y1: screenY(y),
                x2: px2,
                y2: screenY(nextY)
            });

            x = nextX;
            y = nextY;

            if (physics.hasTIR) {

                // Specular reflection:
                // Tangential component remains unchanged,
                // normal component reverses.
                dy = -dy;

            } else {

                // Snell's law at the core-cladding interface
                const sinIncident = Math.cos(
                    Math.abs(physics.internal)
                );

                const sinTransmitted =
                    p.n1 / p.n2 * sinIncident;

                if (Math.abs(sinTransmitted) <= 1) {

                    const transmittedAngle =
                        Math.asin(sinTransmitted);

                    const tangentDirection =
                        Math.sin(transmittedAngle);

                    const normalDirection =
                        Math.cos(transmittedAngle);

                    const sign = boundary > 0 ? 1 : -1;

                    const escapeLength = 0.65;

                    const ex = x + tangentDirection * escapeLength;
                    const ey = y + sign * normalDirection * escapeLength;

                    escapeSegment = {
                        x1: px2,
                        y1: screenY(y),
                        x2: x0 + ex * (x1 - x0) / 12,
                        y2: screenY(ey)
                    };

                }

                escaped = true;
                break;
            }
        }

        // Draw laser ray with glow
        ctx.save();
        ctx.lineCap = "round";

        for (const segment of segments) {

            ctx.beginPath();
            ctx.moveTo(segment.x1, segment.y1);
            ctx.lineTo(segment.x2, segment.y2);

            ctx.strokeStyle = colour;
            ctx.lineWidth = 2.5;
            ctx.shadowColor = colour;
            ctx.shadowBlur = 13;
            ctx.stroke();

        }

        // Draw escaping ray
        if (escaped && escapeSegment) {

            ctx.beginPath();
            ctx.moveTo(escapeSegment.x1, escapeSegment.y1);
            ctx.lineTo(escapeSegment.x2, escapeSegment.y2);

            ctx.strokeStyle = "#ffad53";
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 4]);
            ctx.shadowColor = "#ffad53";
            ctx.shadowBlur = 8;
            ctx.stroke();
            ctx.setLineDash([]);
        }

        ctx.restore();

        // External incident beam
        const entranceY = screenY(p.offset);
        const externalAngle = physics.internal === null
            ? 0
            : p.angle;

        const startX = 65;
        const startY = entranceY +
            Math.tan(toRadians(externalAngle)) * (x0 - startX);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(x0, entranceY);
        ctx.strokeStyle = colour;
        ctx.lineWidth = 2;
        ctx.shadowColor = colour;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();

        // Entrance point
        ctx.beginPath();
        ctx.arc(x0, entranceY, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();

    }

    // Fibre end face
    ctx.fillStyle = "#9bb5d6";
    ctx.fillRect(x1, centerY - claddingHeight, 5, claddingHeight * 2);

    // Measurement label
    ctx.font = "10px Segoe UI";
    ctx.fillStyle = "#a8bbd5";
    ctx.fillText("PROPAGATION DIRECTION →", x1 - 170, h - 17);
}

// Connect every control
Object.values(controls).forEach(control => {
    control.addEventListener("input", drawSimulation);
});

// Reset experiment
document.getElementById("resetBtn").addEventListener("click", () => {

    Object.keys(defaults).forEach(key => {
        controls[key].value = defaults[key];
    });

    drawSimulation();
});

// Initial setup
window.addEventListener("resize", resizeCanvas);

resizeCanvas();
