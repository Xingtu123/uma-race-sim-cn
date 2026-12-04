import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup
from PIL import Image


REPO = Path(__file__).resolve().parents[1]
WIKI = "https://wiki.biligame.com/umamusume/"
PORTRAIT_ID = re.compile(r"Chr[ _]icon[ _]\d+[ _](\d+)[ _]\d+\.png", re.I)
SUPPORT_ID = re.compile(r"Support[ _]thumb[ _](\d+)\.png", re.I)
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS


def catalog(path, id_pattern):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    entries = {}
    for image in soup.select("img[alt][src]"):
        match = id_pattern.fullmatch(image["alt"])
        link = image.find_parent("a", href=True)
        if match is None or link is None or "new" in link.get("class", []):
            continue
        href = urljoin(WIKI, link["href"])
        parsed = urlsplit(href)
        if (not href.startswith(WIKI) or parsed.query
                or not unquote(parsed.path).startswith(("/umamusume/简/【", "/umamusume/【"))):
            continue
        images = image.get("srcset", "").split(",")
        src = images[-1].strip().split()[0] if images[-1].strip() else image["src"]
        entries[match[1]] = (href, urljoin(WIKI, src))
    return entries


def roster_ids(name):
    return [row["id"] for row in json.loads((REPO / "data" / name).read_text(encoding="utf-8"))]


def save_image(image, target):
    if target.suffix == ".jpg":
        image.thumbnail((192, 256), LANCZOS)
        image.convert("RGB").save(target, quality=85, optimize=True)
    else:
        image.thumbnail((256, 280), LANCZOS)
        image.convert("RGBA").save(target, quality=90)


def save_gacha_avatar(source, target):
    # Match the bot's visible frame geometry. The ear area keeps its original height.
    with Image.open(source) as image:
        art = image.convert("RGBA")
    width, height = art.size
    left, right, frame_top, frame_bottom = (
        (5, width - 5, 38, height - 1) if height > width else (10, width - 10, 35, height - 7)
    )
    body_height = right - left
    canvas = Image.new("RGBA", (width, frame_top + body_height + height - frame_bottom))
    canvas.alpha_composite(art.crop((0, 0, width, frame_top)))
    body = art.crop((0, frame_top, width, frame_bottom)).resize((width, body_height), LANCZOS)
    canvas.alpha_composite(body, (0, frame_top))
    canvas.alpha_composite(art.crop((0, frame_bottom, width, height)), (0, frame_top + body_height))
    save_image(canvas, target)


def fetch_image(job):
    src, target = job
    if not src.startswith("https://patchwiki.biligame.com/images/umamusume/"):
        raise ValueError(f"Unexpected image URL: {src}")
    request = Request(src, headers={"User-Agent": "Mozilla/5.0", "Referer": WIKI})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=20) as response:
                if not response.geturl().startswith("https://patchwiki.biligame.com/images/umamusume/"):
                    raise ValueError(f"Unexpected image redirect: {response.geturl()}")
                payload = response.read(3_000_001)
            if len(payload) > 3_000_000:
                raise ValueError(f"Image too large: {src}")
            with Image.open(BytesIO(payload)) as image:
                save_image(image, target)
            return
        except OSError:
            if attempt == 2:
                raise


def main(modules, snapshots, download):
    characters = catalog(snapshots / "bwiki-characters.html", PORTRAIT_ID)
    supports = catalog(snapshots / "bwiki-support-other.html", SUPPORT_ID)
    supports.update(catalog(snapshots / "bwiki-support.html", SUPPORT_ID))
    assets = REPO / "apps/web/src/assets"
    avatars = assets / "competition-avatars"
    avatars.mkdir(parents=True, exist_ok=True)
    jobs = []
    links = {}

    for kind, entries, roster in [
        ("characters", characters, "character-roster.json"),
        ("supports", supports, "support-roster.json"),
    ]:
        ids = roster_ids(roster)
        unlisted = set(ids) - entries.keys()
        if unlisted:
            raise ValueError(f"{kind}: missing BWIKI entries for {', '.join(sorted(unlisted))}")
        links[kind] = {card_id: entries[card_id][0] for card_id in ids}
        for card_id in ids:
            if kind == "characters":
                target = avatars / f"{card_id}.webp"
                source = modules / "uma_gacha_sim" / "trainee-icons" / f"{card_id}.png"
                if source.is_file():
                    save_gacha_avatar(source, target)
            else:
                target = assets / "support-cards" / f"{card_id}.framed.jpg"
                if (target.parent / f"{card_id}.jpg").is_file():
                    continue
            if not target.is_file():
                jobs.append((entries[card_id][1], target))

    if download:
        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(fetch_image, jobs))
    (REPO / "data/competition-wiki-links.json").write_text(
        json.dumps(links, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"BWIKI links: {len(links['characters'])} characters, {len(links['supports'])} supports.")
    print(f"Missing local images: {sum(not target.is_file() for _, target in jobs)}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("modules", type=Path)
    parser.add_argument("snapshots", type=Path)
    parser.add_argument("--download-missing", action="store_true")
    args = parser.parse_args()
    main(args.modules, args.snapshots, args.download_missing)
