"""Build responsive copies of the published, content-addressed venue photos. Originals remain the full-size source."""
import argparse
import hashlib
import json
import re
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path, help="Directory containing the exported locales/<slug> media folders")
    parser.add_argument("--objects", type=Path, required=True, help="Publication inventory with key and SHA-256 per object")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    destination = root / "public" / "venue-previews"
    destination.mkdir(exist_ok=True)
    manifest = {}
    poster_dimensions = {}
    for asset in json.loads(args.objects.read_text(encoding="utf-8-sig")):
        key = Path(asset["key"])
        if len(key.parts) != 3 or key.parts[0] != "locales":
            continue
        source = args.source / key.parts[1] / key.name
        match = re.search(r"-([0-9a-f]{12})\.(?:webp|jpe?g|png|avif)$", source.name, re.I)
        if not match:
            continue
        digest = match[1]
        if hashlib.sha256(source.read_bytes()).hexdigest() != asset["sha256"] or not asset["sha256"].startswith(digest):
            raise ValueError(f"Hash mismatch for {source.name}")
        with Image.open(source) as original:
            photo = ImageOps.exif_transpose(original)
            width = photo.width
            sizes = []
            is_poster = "promo" in source.stem
            if is_poster:
                poster_dimensions[digest] = photo.size
            sizes_to_make = [160, 320, 480, 720 if width < 955 else 840] if is_poster else [160, 480, 720 if width < 955 else 840]
            is_brand = source.stem.startswith("logo-marca-")
            if is_brand:
                sizes_to_make.append(1280)
            for size in sizes_to_make:
                if size >= width * .88 or (size == 160 and not any(s in source.stem for s in ("logo", "portada", "marca", "promo"))):
                    continue
                thumb = photo.resize((size, max(1, round(size * photo.height / width))), Image.Resampling.LANCZOS)
                buf = BytesIO()
                thumb.save(buf, "WEBP", quality=86, method=5, icc_profile=photo.info.get("icc_profile", b""))
                if is_brand:
                    lossless = BytesIO()
                    thumb.save(lossless, "WEBP", lossless=True, method=4, icc_profile=photo.info.get("icc_profile", b""))
                    if lossless.tell() < buf.tell():
                        buf = lossless
                if buf.tell() >= .88 * source.stat().st_size:
                    continue
                (destination / f"{digest}-{size}.webp").write_bytes(buf.getvalue())
                sizes.append(size)
            if sizes:
                manifest[digest] = [width, *sizes]
    index = root / "src" / "lib" / "venuePreviewWidths.json"
    index.write_text(json.dumps(manifest, sort_keys=True, indent=None, separators=(",", ":")).replace("],", "],\n") + "\n", encoding="utf-8")
    index.with_name("venuePromoDimensions.json").write_text(json.dumps(poster_dimensions, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(manifest)} photos with responsive sizes")

if __name__ == "__main__":
    main()
