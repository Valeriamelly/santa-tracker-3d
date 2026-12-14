"""Genera public/og-image.png, la imagen de vista previa al compartir el enlace.

La imagen (1200x630, el tamaño que recomiendan Open Graph y X/Twitter) muestra
el globo con los países, la línea de medianoche, un trineo con renos frente a
la luna y el título. Se dibuja por código para no depender de capturas.

Uso (requiere Python 3 con Pillow y NumPy, y haber hecho `npm install`):
    python3 scripts/og-image.py
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
TOPOLOGY = ROOT / "node_modules" / "world-atlas" / "countries-110m.json"
COUNTRIES = ROOT / "src" / "data" / "countries.json"
OUTPUT = ROOT / "public" / "og-image.png"

WIDTH, HEIGHT = 1200, 630
GLOBE_CENTER = (975, 365)
GLOBE_RADIUS = 262
VIEW_LAT, VIEW_LNG = 18.0, -35.0  # centro de la vista: Atlántico
MIDNIGHT_LNG = -75.0  # meridiano de medianoche dibujado (pasa por Perú)

NIGHT_TOP = np.array([5, 11, 24])
NIGHT_BOTTOM = np.array([12, 30, 60])
OCEAN = np.array([11, 42, 74])
LAND = np.array([232, 241, 245])
GOLD = (255, 209, 102)
RED = (255, 77, 109)
WHITE = (244, 247, 251)
MUTED = (169, 184, 204)

FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype(str(FONT_DIR / name), size)


# --- TopoJSON → anillos de coordenadas -------------------------------------------------


def decode_topology(path: Path) -> list[list[tuple[float, float]]]:
    """Decodifica los arcos cuantizados de TopoJSON y devuelve los anillos exteriores."""
    topo = json.loads(path.read_text())
    scale_x, scale_y = topo["transform"]["scale"]
    shift_x, shift_y = topo["transform"]["translate"]

    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        points = []
        for dx, dy in arc:
            x += dx
            y += dy
            points.append((x * scale_x + shift_x, y * scale_y + shift_y))
        arcs.append(points)

    def arc_points(index: int) -> list[tuple[float, float]]:
        return arcs[index] if index >= 0 else list(reversed(arcs[~index]))

    def ring_points(ring: list[int]) -> list[tuple[float, float]]:
        points: list[tuple[float, float]] = []
        for index in ring:
            pts = arc_points(index)
            points.extend(pts if not points else pts[1:])
        return points

    rings = []
    for geometry in topo["objects"]["countries"]["geometries"]:
        if geometry["type"] == "Polygon":
            polygons = [geometry["arcs"]]
        elif geometry["type"] == "MultiPolygon":
            polygons = geometry["arcs"]
        else:
            continue
        for polygon in polygons:
            rings.append(ring_points(polygon[0]))
    return rings


def land_mask(rings: list[list[tuple[float, float]]], width: int = 4096) -> np.ndarray:
    """Mapa equirectangular de tierra (True) y mar (False)."""
    height = width // 2
    image = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(image)
    for ring in rings:
        # Se "desenrolla" el anillo si cruza el antimeridiano y se dibuja con desplazamientos.
        unwrapped, shift, previous = [], 0.0, None
        for lng, lat in ring:
            if previous is not None:
                if lng - previous > 180:
                    shift -= 360
                elif lng - previous < -180:
                    shift += 360
            unwrapped.append((lng + shift, lat))
            previous = lng
        for offset in (-360, 0, 360):
            pts = [((lng + offset + 180) / 360 * width, (90 - lat) / 180 * height) for lng, lat in unwrapped]
            if len(pts) > 2:
                draw.polygon(pts, fill=255)
    return np.array(image) > 127


# --- Proyección ortográfica --------------------------------------------------------------


def project(lat: float, lng: float) -> tuple[float, float, bool]:
    """Lat/long → píxel en el globo. El tercer valor indica si el punto se ve."""
    phi, lam = math.radians(lat), math.radians(lng)
    phi0, lam0 = math.radians(VIEW_LAT), math.radians(VIEW_LNG)
    cos_c = math.sin(phi0) * math.sin(phi) + math.cos(phi0) * math.cos(phi) * math.cos(lam - lam0)
    x = math.cos(phi) * math.sin(lam - lam0)
    y = math.cos(phi0) * math.sin(phi) - math.sin(phi0) * math.cos(phi) * math.cos(lam - lam0)
    cx, cy = GLOBE_CENTER
    return cx + x * GLOBE_RADIUS, cy - y * GLOBE_RADIUS, cos_c > 0


def render_globe(canvas: np.ndarray, mask: np.ndarray) -> None:
    """Pinta el globo píxel a píxel con la inversa de la proyección ortográfica."""
    cx, cy = GLOBE_CENTER
    ys, xs = np.mgrid[0:HEIGHT, 0:WIDTH]
    nx = (xs - cx) / GLOBE_RADIUS
    ny = (cy - ys) / GLOBE_RADIUS
    rho2 = nx**2 + ny**2
    inside = rho2 <= 1.0
    nz = np.sqrt(np.clip(1 - rho2, 0, 1))

    phi0, lam0 = math.radians(VIEW_LAT), math.radians(VIEW_LNG)
    lat = np.arcsin(np.clip(nz * math.sin(phi0) + ny * math.cos(phi0), -1, 1))
    lng = lam0 + np.arctan2(nx, nz * math.cos(phi0) - ny * math.sin(phi0))
    lat_deg, lng_deg = np.degrees(lat), (np.degrees(lng) + 540) % 360 - 180

    mh, mw = mask.shape
    mx = np.clip(((lng_deg + 180) / 360 * mw).astype(int), 0, mw - 1)
    my = np.clip(((90 - lat_deg) / 180 * mh).astype(int), 0, mh - 1)
    is_land = mask[my, mx]

    # Luz suave desde arriba a la izquierda y lado nocturno hacia el meridiano de medianoche.
    light = np.clip(0.35 + 0.75 * (-0.45 * nx + 0.35 * ny + 0.82 * nz), 0.25, 1.15)
    night = np.cos(np.radians(lng_deg - MIDNIGHT_LNG)) * np.cos(lat)
    light = light * (1 - 0.35 * np.clip(night, 0, 1))

    color = np.where(is_land[..., None], LAND, OCEAN) * light[..., None]
    canvas[inside] = np.clip(color[inside], 0, 255)


# --- Elementos decorativos ---------------------------------------------------------------


def draw_midnight_line(draw: ImageDraw.ImageDraw) -> None:
    points = [project(lat, MIDNIGHT_LNG) for lat in range(-88, 89, 2)]
    visible = [(x, y) for x, y, ok in points if ok]
    for i in range(0, len(visible) - 1, 2):  # línea discontinua
        draw.line([visible[i], visible[i + 1]], fill=GOLD, width=3)


def draw_country_dots(draw: ImageDraw.ImageDraw, countries: list[dict]) -> None:
    for country in countries:
        x, y, ok = project(country["lat"], country["lng"])
        if not ok:
            continue
        # Al este de la medianoche ya es Navidad: regalo entregado (rojo).
        delivered = ((country["lng"] - MIDNIGHT_LNG) % 360) < 180
        color = RED if delivered else GOLD
        draw.ellipse([x - 4, y - 4, x + 4, y + 4], fill=color)


def draw_atmosphere(image: Image.Image) -> Image.Image:
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    cx, cy = GLOBE_CENTER
    r = GLOBE_RADIUS + 18
    gdraw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(124, 196, 255, 170), width=22)
    glow = glow.filter(ImageFilter.GaussianBlur(16))
    return Image.alpha_composite(image, glow)


def draw_stars_and_snow(draw: ImageDraw.ImageDraw, rng: random.Random) -> None:
    for _ in range(260):
        x, y = rng.uniform(0, WIDTH), rng.uniform(0, HEIGHT)
        r = rng.choice([0.6, 0.8, 1.0, 1.4])
        a = rng.randint(90, 230)
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(220, 235, 255, a))
    for _ in range(70):
        x, y = rng.uniform(0, WIDTH), rng.uniform(0, HEIGHT)
        r = rng.uniform(1.5, 3.2)
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, rng.randint(120, 220)))


def draw_moon(image: Image.Image, center: tuple[int, int], radius: int) -> Image.Image:
    layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    ldraw = ImageDraw.Draw(layer)
    cx, cy = center
    ldraw.ellipse([cx - radius - 30, cy - radius - 30, cx + radius + 30, cy + radius + 30], fill=(255, 240, 200, 60))
    layer = layer.filter(ImageFilter.GaussianBlur(25))
    ldraw = ImageDraw.Draw(layer)
    ldraw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=(255, 246, 214, 255))
    for dx, dy, r in [(-25, -15, 14), (20, 22, 10), (28, -28, 7)]:
        ldraw.ellipse([cx + dx - r, cy + dy - r, cx + dx + r, cy + dy + r], fill=(236, 226, 196, 255))
    return Image.alpha_composite(image, layer)


def draw_sleigh_silhouette(draw: ImageDraw.ImageDraw, origin: tuple[float, float], s: float) -> None:
    """Silueta de Santa en su trineo con tres parejas de renos, volando hacia la derecha."""
    ox, oy = origin
    ink = (20, 24, 44, 255)

    def p(x: float, y: float) -> tuple[float, float]:
        return ox + x * s, oy + y * s

    # Trineo con patín curvo.
    draw.polygon([p(0, 0), p(46, 0), p(56, -14), p(52, -22), p(44, -12), p(10, -12), p(4, -30), p(-4, -30)], fill=ink)
    draw.line([p(-6, 6), p(50, 6), p(60, 0), p(62, -6)], fill=ink, width=max(2, int(3 * s)))
    for x in (8, 40):
        draw.line([p(x, 0), p(x, 6)], fill=ink, width=max(2, int(2 * s)))
    # Santa y el saco.
    draw.ellipse([p(12, -34), p(30, -10)], fill=ink)
    draw.ellipse([p(16, -46), p(28, -34)], fill=ink)
    draw.polygon([p(17, -44), p(27, -44), p(14, -56)], fill=ink)
    draw.ellipse([p(-10, -42), p(10, -14)], fill=ink)

    # Renos.
    for i, rx in enumerate((78, 112, 146)):
        ry = -18 - i * 6
        draw.ellipse([p(rx, ry - 6), p(rx + 26, ry + 6)], fill=ink)
        draw.line([p(rx + 22, ry - 2), p(rx + 30, ry - 14)], fill=ink, width=max(2, int(4 * s)))
        draw.ellipse([p(rx + 27, ry - 19), p(rx + 37, ry - 11)], fill=ink)
        for ax in (0, 4):
            draw.line([p(rx + 30 + ax, ry - 18), p(rx + 26 + ax, ry - 28)], fill=ink, width=max(1, int(2 * s)))
            draw.line([p(rx + 27 + ax, ry - 24), p(rx + 22 + ax, ry - 27)], fill=ink, width=max(1, int(2 * s)))
        for lx, kick in ((4, -6), (8, 6), (18, -5), (22, 7)):
            draw.line([p(rx + lx, ry + 4), p(rx + lx + kick, ry + 14)], fill=ink, width=max(1, int(2 * s)))
        # Riendas hasta el trineo.
        draw.line([p(56, -16), p(rx + 4, ry)], fill=ink, width=1)
    # Nariz roja de Rudolph en el reno delantero.
    nx, ny = p(146 + 38, -18 - 12 - 15)
    draw.ellipse([nx - 3 * s, ny - 3 * s, nx + 3 * s, ny + 3 * s], fill=RED + (255,))


def draw_text(draw: ImageDraw.ImageDraw) -> None:
    x = 64
    draw.text((x, 150), "Santa Tracker 3D", font=font(60, bold=True), fill=WHITE)
    draw.text((x, 236), "Sigue a Santa país por país", font=font(28), fill=GOLD)
    draw.text((x, 272), "según la medianoche de cada zona horaria", font=font(28), fill=GOLD)
    bullets = [
        "Cuenta regresiva para Navidad",
        "196 países y territorios",
        "Top 5 navideño de Spotify por país",
    ]
    for i, text in enumerate(bullets):
        y = 360 + i * 46
        draw.ellipse([x, y + 10, x + 12, y + 22], fill=RED)
        draw.text((x + 26, y), text, font=font(25), fill=WHITE)
    draw.text((x, 548), "valeriamelly.github.io/santa-tracker-3d", font=font(22), fill=MUTED)


def main() -> None:
    rng = random.Random(25)  # semilla fija: la imagen sale igual en cada ejecución

    # Fondo: degradado nocturno.
    t = np.linspace(0, 1, HEIGHT)[:, None, None]
    canvas = (NIGHT_TOP * (1 - t) + NIGHT_BOTTOM * t) * np.ones((HEIGHT, WIDTH, 3))

    render_globe(canvas, land_mask(decode_topology(TOPOLOGY)))
    image = Image.fromarray(canvas.astype(np.uint8)).convert("RGBA")

    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw_stars_and_snow(ImageDraw.Draw(overlay), rng)
    image = Image.alpha_composite(image, overlay)
    image = draw_atmosphere(image)
    image = draw_moon(image, (735, 100), 58)

    draw = ImageDraw.Draw(image)
    draw_midnight_line(draw)
    draw_country_dots(draw, json.loads(COUNTRIES.read_text()))
    draw_sleigh_silhouette(draw, (640, 118), 1.15)
    draw_text(draw)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    image.convert("RGB").save(OUTPUT, optimize=True)
    print(f"Escrita {OUTPUT.relative_to(ROOT)} ({WIDTH}x{HEIGHT})")


if __name__ == "__main__":
    main()
