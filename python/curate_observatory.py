"""Pin the display curves, the offline bounds and the cross-release results.

Read only the supplied JSON records. Do not execute the research programs.
The browser does not use the sampled curves for a verdict.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCES = {}


def read(path):
    raw = path.read_bytes()
    SOURCES[path.name] = sha256(raw).hexdigest()
    return json.loads(raw)


def trajectory(field, grid, integration):
    """Sample a degree-five B-spline witness on t = ln(1+z).

    Integrate d ln X/dt = k² and d phi/dt = -k sqrt(X/(B+X)).
    Set phi(0) = 0, as in the event curves. The ordinate is V / rho100.
    The integration uses floating point for the drawing only.
    """
    coefficients = field["samples"]
    resolution = field["resolution"]
    floor = field["floor"] * 1e-12
    b, c, mass = field["params"]
    neutrinos = list(zip(grid["weights"], grid["mom"]))

    def speed(t):
        coordinate = resolution * t
        i = int(coordinate)
        if i + 5 >= len(coefficients):
            value = 0
        else:
            row = coefficients[i:i + 6]
            for degree in range(5, 0, -1):
                for j in range(degree):
                    a = (coordinate - i + degree - j - 1) / degree
                    row[j] += a * (row[j + 1] - row[j])
            value = row[0]
        return (floor + value * 1e-12) * math.exp(-2 * t)

    def derivative(t, ln_x):
        scale = math.exp(t)
        nu = sum(w * math.hypot(mass, scale * p) for w, p in neutrinos)
        background = scale**3 * (b + c + grid["rad"] * scale + grid["nu"] * nu)
        velocity = speed(t)
        return velocity**2, -velocity / math.sqrt(1 + background * math.exp(-ln_x))

    ln_x = math.log(field["x0"])
    phi = 0.
    values = []
    # Four Runge-Kutta stages per step. Use two steps per knot interval.
    for i in range(3000 + 3501):
        t = i / 3000 if i < 3000 else 1 + (i - 3000) / 500
        if i <= 2100 and i % 15 == 0:
            g = speed(t)**2
            values.append([round(n, 9) for n in (math.expm1(t), -1 + g / 3, phi, math.exp(ln_x) * (1 - g / 6))])
        if i == 6500:
            break
        step = 1 / (3000 if i < 3000 else 500)
        k1, p1 = derivative(t, ln_x)
        k2, p2 = derivative(t + step / 2, ln_x + k1 * step / 2)
        k3, p3 = derivative(t + step / 2, ln_x + k2 * step / 2)
        k4, p4 = derivative(t + step, ln_x + k3 * step)
        ln_x += step * (k1 + 2 * k2 + 2 * k3 + k4) / 6
        phi += step * (p1 + 2 * p2 + 2 * p3 + p4) / 6
    if abs(-phi - integration["excursion"]) > 1e-8:
        raise ValueError(f"Scalar excursion differs from the independent integration: {-phi} vs {integration['excursion']}")
    return dict(zip(("z", "w", "phi_over_Mpl", "V_over_rho100"), zip(*values)))


def comparison(source):
    grid = read(source / "grid.json")
    cert = source / "certificates"
    out = {}
    for name in ("BAO", "Pantheon", "Dovekie", "Union"):
        cpl = read(cert / f"{name}-CPL.json")
        examples = read(cert / f"{name}-examples.json")
        low, high = cpl["bound"]["lower"], cpl["upper"]
        if cpl["w0"] != [-3, 1] or cpl["wa"] != [-8, 4] or high != examples["primal"]["CPL"]["upper"]:
            raise ValueError("The CPL box or witness has changed.")
        witness = examples["primal"]["switch"]["upper"]
        data = {"cpl": [low, high], "witness": witness, "difference": witness - high, "ceiling": witness - low}
        for cap in (1, 2):
            record = read(cert / f"{name}{cap}.json")
            ode = read(source / "numeric" / f"{name}{cap}-ode.json")
            field = record["field"]
            lower, upper = record["bound"]["lower"], record["primal"]["upper"]
            if field["cap"] != cap or record["catalogue"] != name or not lower <= ode["fixed_chi2"] * 1e6 <= upper:
                raise ValueError("The numerical witness lies outside the certificate.")
            data[cap] = {
                "bounds": [lower, upper], "gap": [lower - high, upper - low],
                "curve": trajectory(field, grid, ode),
            }
        out[name] = data
    return out


def releases(path):
    data = read(path)
    records = [{"id": r["record"], "title": r["title"], "status": r["status"]} for r in data["records"]]
    m2 = []
    for row in data["fonseca_2021"]["positive_certificates"]:
        if row["axis"] != "M2" or row["plane"] != "pdf2D_M2M1":
            continue
        if not row["independent_check_equal"] or row["record"] != 4773599:
            raise ValueError("The independent M2 checks do not agree.")
        m2.append({"archive": row["file"], "enclosure": row["unmatched_enclosure_1e-12"]})
    return {"records": records, "m2": m2}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--theorem", type=Path, required=True)
    parser.add_argument("--sweep", type=Path, required=True)
    args = parser.parse_args()
    record = {"schema": "observatory/1", "catalogs": comparison(args.theorem),
              "sweep": releases(args.sweep), "sha256": SOURCES}
    raw = (json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    path = "evidence/observations.json"
    (ROOT / "public" / path).write_bytes(raw)
    pin = ("// Generated by python/curate_observatory.py.\n"
           f'export const OBSERVATION_PIN = {{ path: "{path}", bytes: {len(raw)},\n'
           f'  sha256: "{sha256(raw).hexdigest()}" }} as const;\n')
    (ROOT / "src" / "evidence" / "observation-pin.ts").write_text(pin)
    print(pin)


if __name__ == "__main__":
    main()
