from PIL import Image, ImageDraw

RED = (225, 29, 72, 255)      # brand #E11D48
RED_DEEP = (190, 18, 60, 255) # brandPrimary #BE123C
WHITE = (255, 255, 255, 255)


def draw_bubbly_h(draw, size, color=WHITE):
    """Draw a chunky, bubbly rounded 'H' centred in a `size`x`size` box."""
    w = size
    # Geometry: two vertical bars + one horizontal cross-bar, all rounded.
    bar_w = int(w * 0.20)
    bar_h = int(w * 0.56)
    top = (w - bar_h) // 2
    left_x = int(w * 0.20)
    right_x = w - left_x - bar_w
    radius = bar_w // 2  # fully rounded ends -> bubbly

    # left vertical
    draw.rounded_rectangle([left_x, top, left_x + bar_w, top + bar_h], radius=radius, fill=color)
    # right vertical
    draw.rounded_rectangle([right_x, top, right_x + bar_w, top + bar_h], radius=radius, fill=color)
    # cross bar
    cb_h = int(w * 0.19)
    cb_top = (w - cb_h) // 2
    draw.rounded_rectangle([left_x, cb_top, right_x + bar_w, cb_top + cb_h], radius=cb_h // 2, fill=color)


def rounded_bg(size, radius_ratio=0.0):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if radius_ratio > 0:
        r = int(size * radius_ratio)
        d.rounded_rectangle([0, 0, size, size], radius=r, fill=RED)
    else:
        d.rectangle([0, 0, size, size], fill=RED)
    return img, d


def make_icon(path, size=1024):
    # full square red background with white bubbly H (stores mask to square automatically)
    img, d = rounded_bg(size, 0.0)
    draw_bubbly_h(d, size)
    img.save(path)


def make_adaptive(path, size=1024):
    # foreground only: transparent bg, H sits in the ~66% safe zone
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(size * 0.66)
    layer = Image.new("RGBA", (inner, inner), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    draw_bubbly_h(d, inner)
    img.paste(layer, ((size - inner) // 2, (size - inner) // 2), layer)
    img.save(path)


def make_splash(path, size=512):
    # white bubbly H on transparent (splash bg colour is set in app.json)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    draw_bubbly_h(d, size)
    img.save(path)


def make_favicon(path, size=96):
    img, d = rounded_bg(size, 0.22)
    draw_bubbly_h(d, size)
    img.save(path)


if __name__ == "__main__":
    base = "/app/frontend/assets/images"
    make_icon(f"{base}/icon.png")
    make_adaptive(f"{base}/adaptive-icon.png")
    make_splash(f"{base}/splash-image.png")
    make_favicon(f"{base}/favicon.png")
    print("icons generated")
