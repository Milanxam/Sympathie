"""Rebuild a sharper OG share banner from home-mark.webp."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "web" / "public"
MARK = ROOT / "home-mark.webp"
OUT = ROOT / "og-banner.png"

W, H = 2400, 1260  # 2× classic OG size for sharper previews
BG = (236, 227, 208)
INK = (43, 39, 27)
MUTED = (92, 84, 57)


def load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = (
        [
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            "/usr/share/fonts/truetype/macos/Inter-Bold.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\arial.ttf",
            "/usr/share/fonts/truetype/macos/Inter-Regular.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    )
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def main() -> None:
    mark = Image.open(MARK).convert("RGBA")
    canvas = Image.new("RGB", (W, H), BG)

    pad_x = 160
    pad_top = 100
    text_block = 280
    pad_bottom = 100
    art_box_h = H - pad_top - text_block - pad_bottom
    art_box_w = W - 2 * pad_x

    mw, mh = mark.size
    scale = min(art_box_w / mw, art_box_h / mh)
    nw, nh = int(mw * scale), int(mh * scale)
    mark_r = mark.resize((nw, nh), Image.Resampling.LANCZOS)
    ax = (W - nw) // 2
    ay = pad_top + (art_box_h - nh) // 2
    canvas.paste(mark_r, (ax, ay), mark_r)

    draw = ImageDraw.Draw(canvas)
    title_font = load_font(120, bold=True)
    sub_font = load_font(56, bold=False)
    title = "Piko"
    subtitle = "Join the game"

    tb = draw.textbbox((0, 0), title, font=title_font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    sb = draw.textbbox((0, 0), subtitle, font=sub_font)
    sw, sh = sb[2] - sb[0], sb[3] - sb[1]
    text_top = pad_top + art_box_h + 36
    draw.text(((W - tw) / 2, text_top), title, fill=INK, font=title_font)
    draw.text(((W - sw) / 2, text_top + th + 24), subtitle, fill=MUTED, font=sub_font)

    canvas.save(OUT, "PNG", optimize=True)
    print(f"wrote {OUT} {canvas.size} {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
