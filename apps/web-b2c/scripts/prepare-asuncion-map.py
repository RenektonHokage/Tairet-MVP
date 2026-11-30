"""Extract vector geometry and street label anchors from the approved local map.

    python prepare-asuncion-map.py <approved HTML> <output.json>
"""

import json
import math
import re
import sys
from pathlib import Path


def decode(line):
    """Decode the source's signed, delta-encoded polyline."""
    values = []
    value = shift = x = y = 0
    for char in line:
        digit = ord(char) - 63
        value |= (digit & 31) << shift
        if digit >= 32:
            shift += 5
        else:
            values.append(~(value >> 1) if value & 1 else value >> 1)
            value = shift = 0

    points = []
    for dx, dy in zip(values[::2], values[1::2]):
        x += dx
        y += dy
        points.append((x, y))
    return points


def anchors(points, road, extent):
    segments = [
        (start, end, math.dist(start, end))
        for start, end in zip(points, points[1:])
        if start != end
    ]
    if not segments:
        if points:
            yield (*points[0], 0, 0)
        return

    length = sum(distance for _, _, distance in segments)
    # Alternate anchors let a long street retain its name as another block enters view.
    count = max(1, min(12, math.ceil(length / (extent * 0.35)))) if road else 1
    for index in range(count):
        remaining = length * (index + 0.5) / count
        for start, end, distance in segments:
            if remaining > distance:
                remaining -= distance
                continue
            dx, dy = end[0] - start[0], end[1] - start[1]
            angle = math.degrees(math.atan2(dy, dx)) if road else 0
            if angle > 90:
                angle -= 180
            if angle < -90:
                angle += 180
            yield (
                round(start[0] + dx * remaining / distance),
                round(start[1] + dy * remaining / distance),
                round(angle),
                round(length),
            )
            break


def extract(html):
    assignment = re.search(r"window\.TairetBasemapData\s*=\s*(?=\{)", html)
    if not assignment:
        raise ValueError("Falta la geometría vectorial del plano aprobado")
    data, _ = json.JSONDecoder().raw_decode(html[assignment.end():])
    if (data["sourceZoom"], data["extent"], data["encoding"]) != (14, 4096, "delta5"):
        raise ValueError("Revisar la proyección antes de cambiar de fuente")

    coords = [tuple(map(int, key.split("/"))) for key in data["tiles"]]
    origin = [min(p[i] for p in coords) for i in (0, 1)]
    size = [max(p[i] for p in coords) - origin[i] + 1 for i in (0, 1)]
    if (origin, size) != ([5567, 9379], [8, 6]) or len(coords) != 48:
        raise ValueError("La cobertura del archivo difiere del plano aprobado")

    tiles, labels = {}, {}
    extent = data["extent"]
    abbreviations = (
        ("Avenida ", "Av. "),
        ("Doctor ", "Dr. "),
        ("General ", "Gral. "),
        ("Presidente ", "Pdte. "),
    )
    for key, features in data["tiles"].items():
        tx, ty = (int(part) - origin[i] for i, part in enumerate(key.split("/")))
        areas = {kind: [] for kind in ("park", "sand", "water")}
        roads = [[] for _ in range(7)]
        waterways = [[], []]
        for area in features["areas"]:
            areas[area["k"]].extend(area["g"])
        for road in features["roads"]:
            roads[road["r"]].extend(road["g"])
        for water in features["waterways"]:
            waterways[water["r"]].extend(water["g"])
        tiles[f"{tx}/{ty}"] = {**areas, "roads": roads, "waterways": waterways}

        for feature in features["labels"]:
            kind, name, rank = feature["k"], feature["n"], feature["r"]
            if kind == "place":
                name = name.removesuffix(" (Asunción)")
            elif kind == "road":
                for full, short in abbreviations:
                    if name.startswith(full):
                        name = short + name[len(full):]
            for line in feature["g"]:
                for x, y, angle, length in anchors(decode(line), kind == "road", extent):
                    # Buffered copies from adjacent tiles do not own this anchor.
                    if not (0 <= x < extent and 0 <= y < extent):
                        continue
                    wx, wy = tx * extent + x, ty * extent + y
                    identity = (kind, name, round(wx / 96), round(wy / 96))
                    if identity not in labels or length > labels[identity][-1]:
                        labels[identity] = [kind, rank, name, wx, wy, angle, length]

    priority = {"place": 0, "water": 1, "road": 2, "park": 3}
    ordered = sorted(
        labels.values(),
        key=lambda f: (priority[f[0]], f[1], -f[-1], f[2], f[3], f[4]),
    )
    return {
        "source": data["sourceSnapshot"],
        "license": data["license"],
        "origin": origin,
        "size": size,
        "extent": extent,
        "zoom": data["sourceZoom"],
        "tiles": tiles,
        "labels": ordered,
    }


def overview_line(encoded, closed):
    """Generalize below one screen pixel at the overview's largest zoom (z14)."""
    points = decode(encoded)
    if not points:
        return None
    if closed and points[-1] != points[0]:
        points.append(points[0])

    # Douglas–Peucker keeps bends and endpoints, including the ends of clipped streets.
    keep = {0, len(points) - 1}
    segments = [(0, len(points) - 1)]
    while segments:
        first, last = segments.pop()
        ax, ay = points[first]
        dx, dy = points[last][0] - ax, points[last][1] - ay
        length_sq = dx * dx + dy * dy
        farthest, error_sq = None, 9 ** 2
        for i in range(first + 1, last):
            x, y = points[i][0] - ax, points[i][1] - ay
            t = min(1, max(0, (x * dx + y * dy) / length_sq)) if length_sq else 0
            distance = (x - t * dx) ** 2 + (y - t * dy) ** 2
            if distance > error_sq:
                farthest, error_sq = i, distance
        if farthest is not None:
            keep.add(farthest)
            segments.extend(((first, farthest), (farthest, last)))

    coords = []
    for i in sorted(keep):
        point = tuple(round(value / 8) for value in points[i])
        if not coords or coords[-1] != point:
            coords.append(point)
    if closed and coords[0] == coords[-1]:
        coords.pop()  # The renderer closes each ring.
    if len(coords) < (3 if closed else 2):
        return None
    chars = []
    previous = (0, 0)
    for point in coords:
        for value, old in zip(point, previous):
            delta = value - old
            n = delta * 2 if delta >= 0 else -2 * delta - 1
            while n >= 32:
                chars.append(chr(63 + (n & 31) + 32))
                n >>= 5
            chars.append(chr(63 + n))
        previous = point
    return "".join(chars)


def write_maps(result, path):
    def save(file, data):
        file.write_bytes(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))

    def lines(group, closed=False):
        return [line for source in group if (line := overview_line(source, closed))]

    directory = path.parent / "asuncion-streets"
    directory.mkdir(parents=True, exist_ok=True)
    sectors, overview = {}, {}
    for key, tile in result["tiles"].items():
        x, y = map(int, key.split("/"))
        sectors.setdefault((x // 2, y // 2), {})[key] = tile
        overview[key] = {
            **{kind: lines(tile[kind], True) for kind in ("park", "sand", "water")},
            "roads": [lines(group) if rank < 5 else [] for rank, group in enumerate(tile["roads"])],
            "waterways": [lines(group) for group in tile["waterways"]],
        }
    for (x, y), tiles in sectors.items():
        save(directory / f"calles-{x}-{y}.json", tiles)
    save(path, {**result, "tiles": overview, "overviewStep": 8})


if __name__ == "__main__":
    data = extract(Path(sys.argv[1]).read_text(encoding="utf-8"))
    write_maps(data, Path(sys.argv[2]))
