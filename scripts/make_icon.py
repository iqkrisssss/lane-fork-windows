import zlib, struct

W = H = 512
R = 112
BAR_W, GAP = 44, 22
HEIGHTS = [120, 200, 280, 200, 150]
START_X = (W - (len(HEIGHTS) * BAR_W + (len(HEIGHTS) - 1) * GAP)) // 2

bars = []
for i, h in enumerate(HEIGHTS):
    x0 = START_X + i * (BAR_W + GAP)
    bars.append((x0, x0 + BAR_W, H // 2 - h // 2, H // 2 + h // 2))


def inside(x, y):
    cx = min(max(x, R), W - 1 - R)
    cy = min(max(y, R), H - 1 - R)
    return (x - cx) ** 2 + (y - cy) ** 2 <= R * R


def in_bar(x, y):
    for x0, x1, y0, y1 in bars:
        if x0 <= x < x1 and y0 <= y < y1:
            return True
    return False


rows = []
for y in range(H):
    row = bytearray([0])
    for x in range(W):
        if not inside(x, y):
            row += bytes([0, 0, 0, 0])
        elif in_bar(x, y):
            row += bytes([255, 255, 255, 255])
        else:
            t = (x + y) / (2 * W)
            r = int(124 + (30 - 124) * t)
            g = int(92 + (190 - 92) * t)
            b = int(255 + (220 - 255) * t)
            row += bytes([r, g, b, 255])
    rows.append(bytes(row))
raw = b''.join(rows)


def chunk(t, d):
    c = struct.pack('>I', len(d)) + t + d
    return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)


png = (b'\x89PNG\r\n\x1a\n'
       + chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 6, 0, 0, 0))
       + chunk(b'IDAT', zlib.compress(raw))
       + chunk(b'IEND', b''))
open('app-icon.png', 'wb').write(png)
