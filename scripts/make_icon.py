import zlib, struct

W = H = 512
rows = []
for y in range(H):
    row = bytearray([0])
    for x in range(W):
        dx, dy = x - W / 2, y - H / 2
        if dx * dx + dy * dy < (W * 0.45) ** 2:
            row += bytes([int(90 + x * 0.2), int(60 + y * 0.1), 230, 255])
        else:
            row += bytes([0, 0, 0, 0])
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
