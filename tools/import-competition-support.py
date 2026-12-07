import argparse
import hashlib
import json
from pathlib import Path
from shutil import copyfile

from PIL import Image, ImageOps


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main(modules, release_data):
    repo = Path(__file__).resolve().parents[1]
    lookup = modules / "uma_card_lookup"
    gacha = modules / "uma_gacha_sim"
    guess = modules / "uma_guess" / "data"
    types = load(gacha / "support-types.json")
    reference = {card["support_id"]: card for card in load(release_data)} if release_data else {}
    roster_path = repo / "data/support-roster.json"
    previous = {card["id"]: card for card in load(roster_path)} if roster_path.exists() else {}
    gold_skills = {row["id"].split("-b")[0] for row in load(repo / "data/skills.json") if row["rarity"] == "rareEvolved"}
    cards = {card["id"]: card for card in load(guess / "support_uaf.json")["cards"] if card["id"] < 30000}
    cards.update({card["id"]: card for card in load(lookup / "cards.json")})
    art_dir = repo / "apps/web/src/assets/support-cards"
    art_dir.mkdir(parents=True, exist_ok=True)
    badge_dir = repo / "apps/web/src/assets/support-badges"
    badge_dir.mkdir(parents=True, exist_ok=True)
    for name in ["rarity-ssr", "type-speed", "type-stamina", "type-power", "type-guts",
                 "type-wisdom", "type-friend", "type-group"]:
        copyfile(gacha / "ui" / f"{name}.png", badge_dir / f"{name}.png")
    lanczos = getattr(Image, "Resampling", Image).LANCZOS
    rows = []

    for card_id, card in sorted(cards.items()):
        header, _, _ = card["name"].partition("\n")
        rarity, name = header.split(" ", 1)
        card_type = card.get("type", types.get(str(card_id)))
        if not card_type:
            continue
        if card_type == "wisdom":
            card_type = "intelligence"
        url = card.get("url") or ""
        digest = hashlib.sha256(url.encode()).hexdigest()
        # The guessing game caches framed card thumbnails. Other sources are full card artwork.
        guess_thumbnail = guess / f"{digest}.png"
        candidates = [
            gacha / "art" / f"{card_id}.jpg",
            lookup / "art" / f"{card_id}.png",
            gacha / f"{card_id}.png",
            guess_thumbnail,
        ]
        image_path = next((path for path in candidates if path.is_file()), None)
        if image_path:
            with Image.open(image_path) as image:
                thumb = ImageOps.fit(image.convert("RGB"), (144, 192), lanczos)
                suffix = ".framed.jpg" if image_path == guess_thumbnail else ".jpg"
                thumb.save(art_dir / f"{card_id}{suffix}", quality=82, optimize=True)
        reference_card = reference.get(card_id, {})
        saved_card = previous.get(str(card_id), {})
        owner_id = reference_card.get("char_id") or saved_card.get("ownerId")
        if not owner_id:
            raise ValueError(f"Missing character ID for support card {card_id}; supply --release-data")
        event_skills = [str(skill_id) for skill_id in reference_card.get("event_skills", []) if str(skill_id) in gold_skills]
        mapped_gold = [str(skill["id"]) for skill in card.get("gold", []) if skill.get("id")]
        gold_ids = list(dict.fromkeys(mapped_gold + event_skills))
        rows.append(dict(
            id=str(card_id), name=name, rarity=rarity, type=card_type,
            release=reference_card.get("release") or saved_card.get("release") or card.get("release"),
            goldSkillIds=gold_ids, ownerId=str(owner_id),
        ))

    with roster_path.open("w", encoding="utf-8", newline="\n") as output:
        lines = [json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows]
        output.write("[\n  " + ",\n  ".join(lines) + "\n]\n")
    print(f"导入 {len(rows)} 张协助卡，{len(list(art_dir.glob('*.jpg')))} 张本地卡图")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("modules", type=Path)
    parser.add_argument("--release-data", type=Path)
    args = parser.parse_args()
    main(args.modules, args.release_data)
