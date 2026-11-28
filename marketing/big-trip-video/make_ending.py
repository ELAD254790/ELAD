#!/usr/bin/env python3
"""
Étoile Swimwear – "the big trip" ending.

Takes the edited video (vertical, any length), and in its last seconds:
  1. blurs the footage gradually (soft, not a cut),
  2. darkens it slightly so the text reads,
  3. fades in the headline, the prices and the logo one after another,
  4. holds the end card for a few seconds,
  5. (optional) lays a music track under everything with a fade-out.

Usage:
  python3 make_ending.py INPUT.mp4 OUTPUT.mp4 [--music track.mp3] [--hold 3.0]
         [--blur-start SECONDS_BEFORE_END] [--keep-audio]

Also writes the overlay layers as transparent PNGs to assets/overlays/
so they can be dropped into CapCut / Premiere / InShot by hand instead.
"""
import argparse
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
FONTS = HERE / "assets" / "fonts"
W, H = 1080, 1920

# ---- Copy (edit here) ----------------------------------------------------
HEADLINE = "טסה לטיול הגדול?"
SUBLINE = "קחי את כולם. המזוודה כבר תסתדר"
OFFER_LABEL = "מבצע הטיול הגדול"
PRICE_1 = "1 ב־250₪"
PRICE_2 = "2 ב־400₪"


def font(name, size):
    return ImageFont.truetype(str(FONTS / f"{name}.ttf"), size)


def text_layer(draw_fn):
    """Full-frame transparent layer with a soft shadow under the drawn content."""
    fg = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(fg), fg)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow.putalpha(fg.getchannel("A").point(lambda a: int(a * 0.45)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.alpha_composite(shadow, (0, 4))
    out.alpha_composite(fg)
    return out


def rtl(d, y, s, f, fill):
    d.text((W // 2, y), s, font=f, fill=fill, anchor="mm", direction="rtl")


def render_overlays(out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)
    white = (255, 255, 255, 255)
    soft = (255, 255, 255, 225)
    cream = (245, 238, 226, 255)

    def headline(d, _):
        rtl(d, 600, HEADLINE, font("FrankRuhlLibre-Medium", 112), white)
        rtl(d, 715, SUBLINE, font("Assistant-Light", 46), soft)

    def prices(d, _):
        rtl(d, 900, OFFER_LABEL, font("Assistant-Regular", 38), soft)
        d.line([(W // 2 - 70, 945), (W // 2 + 70, 945)], fill=(255, 255, 255, 170), width=2)
        rtl(d, 1030, PRICE_1, font("FrankRuhlLibre-Regular", 92), cream)
        rtl(d, 1150, PRICE_2, font("FrankRuhlLibre-Regular", 92), cream)

    def logo(_, img):
        lg = Image.open(HERE / "assets" / "logo-white.png")
        lw = 210
        lg = lg.resize((lw, round(lg.height * lw / lg.width)), Image.LANCZOS)
        lg.putalpha(lg.getchannel("A").point(lambda a: int(a * 0.9)))
        img.alpha_composite(lg, ((W - lw) // 2, 1290))

    paths = {}
    for name, fn in (("1-headline", headline), ("2-prices", prices), ("3-logo", logo)):
        p = out_dir / f"{name}.png"
        text_layer(fn).save(p)
        paths[name] = p
    # one flattened version too, handy for a static story / thumbnail
    full = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for p in paths.values():
        full.alpha_composite(Image.open(p))
    full.save(out_dir / "endcard-all-layers.png")
    return paths


def probe(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type",
         "-of", "json", str(path)], capture_output=True, text=True, check=True)
    info = json.loads(r.stdout)
    dur = float(info["format"]["duration"])
    has_audio = any(s["codec_type"] == "audio" for s in info["streams"])
    return dur, has_audio


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--music", help="music track (mp3/wav/m4a)")
    ap.add_argument("--hold", type=float, default=3.0, help="seconds the end card holds after the footage ends")
    ap.add_argument("--blur-start", type=float, default=1.8, help="seconds before the footage ends that the blur starts")
    ap.add_argument("--blur-len", type=float, default=1.6, help="how long the blur takes to reach full strength")
    ap.add_argument("--keep-audio", action="store_true", help="keep the original clip audio (dialogue / airport ambience)")
    ap.add_argument("--music-volume", type=float, default=0.8)
    a = ap.parse_args()

    layers = render_overlays(HERE / "assets" / "overlays")
    dur, has_audio = probe(a.input)
    total = dur + a.hold
    bs = max(0.0, dur - a.blur_start)
    bl = a.blur_len
    t_head, t_price, t_logo = bs + bl * 0.8, bs + bl * 0.8 + 0.7, bs + bl * 0.8 + 1.4

    cmd = ["ffmpeg", "-y", "-i", a.input]
    for p in layers.values():
        cmd += ["-loop", "1", "-t", f"{total:.3f}", "-i", str(p)]
    music_idx = None
    if a.music:
        music_idx = 4
        cmd += ["-i", a.music]

    k = f"clip((T-{bs:.3f})/{bl:.3f},0,1)"
    vf = (
        f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps=30,"
        f"format=yuv420p,tpad=stop_mode=clone:stop_duration={a.hold:.3f},split[a][b];"
        f"[b]gblur=sigma=38:steps=3,eq=brightness=-0.17:saturation=1.08,vignette=angle=PI/3.2[bb];"
        f"[a][bb]blend=all_expr='A*(1-{k})+B*{k}'[base];"
        f"[1:v]format=rgba,fade=t=in:st={t_head:.3f}:d=0.8:alpha=1[l1];"
        f"[2:v]format=rgba,fade=t=in:st={t_price:.3f}:d=0.8:alpha=1[l2];"
        f"[3:v]format=rgba,fade=t=in:st={t_logo:.3f}:d=1.0:alpha=1[l3];"
        f"[base][l1]overlay=0:0:shortest=1[v1];[v1][l2]overlay=0:0:shortest=1[v2];"
        f"[v2][l3]overlay=0:0:shortest=1,format=yuv420p[v]"
    )

    audio_parts, amap = [], []
    fade_out = f"afade=t=out:st={total - 1.2:.3f}:d=1.2"
    if a.keep_audio and has_audio:
        audio_parts.append(f"[0:a]apad,atrim=0:{total:.3f}[orig]")
    if music_idx is not None:
        audio_parts.append(
            f"[{music_idx}:a]atrim=0:{total:.3f},volume={a.music_volume},afade=t=in:d=0.3[mus]")
    if audio_parts:
        if len(audio_parts) == 2:
            audio_parts.append(f"[orig][mus]amix=inputs=2:duration=longest:normalize=0,{fade_out}[aout]")
        else:
            src = "orig" if a.keep_audio and has_audio else "mus"
            audio_parts.append(f"[{src}]{fade_out}[aout]")
        vf += ";" + ";".join(audio_parts)
        amap = ["-map", "[aout]", "-c:a", "aac", "-b:a", "192k"]

    cmd += ["-filter_complex", vf, "-map", "[v]", *amap,
            "-t", f"{total:.3f}", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", a.output]
    subprocess.run(cmd, check=True)
    print(f"done -> {a.output}  ({total:.1f}s, blur from {bs:.1f}s)")


if __name__ == "__main__":
    main()
