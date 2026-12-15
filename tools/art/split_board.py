"""
Splits a generated top-down square board into the layers the scene draws.

Inputs (from an image test run, see the art run log):
  --board     the full board image (Krea 2 Turbo, 1024 px, a 5 by 5 grid of tiles)
  --ground    Qwen-Image-Layered's ground layer: the garden with empty gravel (any size)
  --pond      Qwen-Image-Layered's pond layer (transparent PNG)
  --temples   Qwen-Image-Layered's temple tile layer (transparent PNG), used to find the grid
Outputs, in --out:
  ground.webp             the garden with empty raked gravel, no tiles
  pond.webp               the koi pond corner on its own, so it can move
  tile-<row>-<col>.webp   each tile, cut from the full-size board along its dark outline
  board.json              where the tile grid sits in the ground image, and each tile's offset

Rows count from the top of the image and columns from the left. The two temple
tiles sit in the middle column of the top and bottom rows. Needs Pillow, NumPy and SciPy.
"""
import argparse, json, os
import numpy as np
from PIL import Image
from scipy import ndimage

ap = argparse.ArgumentParser()
for k in ["board", "ground", "pond", "temples", "out"]:
    ap.add_argument("--" + k, required=True)
ap.add_argument("--grid", type=int, default=5)
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
N = a.grid

board = np.array(Image.open(a.board).convert("RGB"))
W = board.shape[1]
def layer(p):
    return Image.open(p).convert("RGBA").resize((W, W), Image.LANCZOS)

ground, pond = layer(a.ground), layer(a.pond)
g = Image.alpha_composite(pond, ground)  # the pond fills the ground's few see-through pixels
g = Image.alpha_composite(Image.new("RGBA", g.size, (241, 231, 210, 255)), g)
g.convert("RGB").save(os.path.join(a.out, "ground.webp"), quality=88)
pond.save(os.path.join(a.out, "pond.webp"), quality=88)

# The grid: the two temple tiles are the middle of the top and bottom rows.
t = np.array(layer(a.temples))[..., 3] > 128
lab, n = ndimage.label(ndimage.binary_opening(t, iterations=2))
cents = sorted(((s[1].start + s[1].stop) / 2, (s[0].start + s[0].stop) / 2) for s in ndimage.find_objects(lab))
cents = sorted(cents, key=lambda c: c[1])
(cxa, ytop), (cxb, ybot) = cents[0], cents[-1]
pitch = (ybot - ytop) / (N - 1)
x0, y0 = (cxa + cxb) / 2 - (N // 2) * pitch, ytop

lum = board.mean(axis=2)
half = int(pitch * 0.62)


def outline_mask(region):
    """The tile's shape: its dark key-block outline, closed and filled. Tries harder closings until the outline holds."""
    for close in (2, 3, 4, 6, 8):
        dark = ndimage.binary_closing(region < 95, iterations=close)
        filled = ndimage.binary_fill_holes(dark)
        lab, _ = ndimage.label(filled)
        k = lab[half, half]
        if k and (lab == k).mean() > 0.4:
            m = lab == k
            # Smooth the edge: open away specks of gravel, then round off the outline.
            m = ndimage.binary_opening(m, iterations=2)
            return m
    return None


cuts, good = {}, []
for r in range(N):
    for c in range(N):
        X, Y = int(round(x0 + c * pitch)), int(round(y0 + r * pitch))
        sl = (slice(Y - half, Y + half), slice(X - half, X + half))
        m = outline_mask(lum[sl])
        cuts[(r, c)] = (sl, m)
        if m is not None:
            good.append(m)
# A tile whose outline never closed takes the typical tile shape instead.
typical = ndimage.binary_erosion(np.mean(good, axis=0) > 0.5, iterations=3)

tiles = {}
for (r, c), (sl, m) in cuts.items():
    if m is None:
        m = typical
    # Soft, anti-aliased edge: blur the hard mask a little.
    alpha = ndimage.gaussian_filter(m.astype(float), 0.8)
    alpha = np.clip((alpha - 0.2) / 0.6, 0, 1)
    ys, xs = np.nonzero(alpha > 0.02)
    ya, yb, xa, xb = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = np.dstack([board[sl][ya:yb, xa:xb], (alpha[ya:yb, xa:xb] * 255).astype(np.uint8)])
    name = f"tile-{r}-{c}.webp"
    Image.fromarray(rgba).save(os.path.join(a.out, name), quality=92)
    tiles[f"{r}-{c}"] = {"file": name, "dx": int(xa - half), "dy": int(ya - half), "w": int(xb - xa), "h": int(yb - ya)}

json.dump({
    "size": W,
    "grid": N,
    "firstCenter": {"x": round(x0, 1), "y": round(y0, 1)},
    "pitch": round(pitch, 2),
    "tiles": tiles,
}, open(os.path.join(a.out, "board.json"), "w"), indent=1)
print(len(tiles), "tiles,", len(good), "cut along their outline, pitch", round(pitch, 1), "px")
