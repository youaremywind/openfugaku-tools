#include "instant.h"

/* Nominal paper and exposure sizes, mm. The panorama sheet is a design
 * choice. Keep the encoder window on 16 x 8 MCU boundaries. */
struct sheet { unsigned width, height, photo_w, photo_h; const char *brand; };
static const struct sheet sheets[] = {
    [WIDE]     = {108, 86, 98, 62, "INSTAX"},
    [SQUARE]   = {72, 86, 62, 62, "INSTAX"},
    [MINI]     = {54, 86, 46, 62, "INSTAX"},
    [POLAROID] = {88, 107, 79, 79, "POLAROID"},
    [PANORAMA] = {75, 39, 65, 24, "65:24"},
};

/* Standard X-H2S still sizes. Do not consume thumbnails, movie buffers or
 * unknown dimensions. The integration must separately select single-shot JPEG. */
static int still_size(unsigned w, unsigned h) {
    return (w == 6240 && (h == 4160 || h == 3512)) ||
           (w == 4416 && (h == 2944 || h == 2488)) ||
           (w == 3120 && (h == 2080 || h == 1760)) ||
           (w == h && (w == 4160 || w == 2944 || w == 2080));
}

int xh2s_layout(uint32_t width, uint32_t height, uint32_t format,
                struct print_window *out) {
    if (!out || !still_size(width, height) || format > PANORAMA) return 0;
    const struct sheet *s = &sheets[format];
    unsigned w = width, h = height;
    if (width * s->height > height * s->width)
        w = height * s->width / s->height;
    else
        h = width * s->height / s->width;
    w &= ~15u;
    h &= ~7u;
    out->x = (width - w) / 2;
    out->y = (height - h) / 2;
    out->width = w;
    out->height = h;
    out->left = (w * (s->width - s->photo_w) / (2 * s->width) + 1) & ~1u;
    out->right = w - out->left;
    out->top = (5 * h + s->height / 2) / s->height;
    out->bottom = out->top + ((w - 2 * out->left) * s->photo_h + s->photo_w / 2) / s->photo_w;
    return 1;
}

static int valid_date(unsigned date) {
    static const unsigned days[] = {31,28,31,30,31,30,31,31,30,31,30,31};
    unsigned y = date / 10000, m = date / 100 % 100, d = date % 100;
    if (y < 2000 || y > 2099 || m < 1 || m > 12 || !d) return 0;
    return d <= days[m - 1] + (m == 2 && y % 4 == 0);
}

struct ink { uint8_t y, cb, cr; };
static const struct ink paper[] = {
    [WHITE] = {249,126,129}, [CREAM] = {230,112,137},
    [BLACK] = {29,129,128}, [SLATE] = {90,131,126}, [WINTER] = {241,123,131},
};

static void fill(uint8_t *row, unsigned left, unsigned right, struct ink ink) {
    for (unsigned x = left; x < right; x += 2) {
        row[2*x] = row[2*x + 1] = ink.y;
        row[2*x + 2] = ink.cb;
        row[2*x + 3] = ink.cr;
    }
}

/* A fixed noise field with a lifted black point and slightly reduced chroma.
 * The input is always the camera's developed picture, never the raw mosaic. */
static void silver(uint8_t *row, unsigned left, unsigned right, uint32_t *seed) {
    for (unsigned x = left; x < right; x += 2) {
        uint8_t *pair = row + 2*x;
        for (unsigned i = 0; i < 2; ++i) {
            *seed = *seed * 1664525u + 1013904223u;
            int noise = (int)(*seed >> 28) - 8;
            pair[i] = (uint8_t)(13 + (pair[i] * 232 >> 8) + noise);
        }
        pair[2] = (uint8_t)(14 + (pair[2] * 220 >> 8));
        pair[3] = (uint8_t)(21 + (pair[3] * 220 >> 8));
    }
}

/* Five-bit rows for the small set of imprint characters. */
static const uint8_t font['X' - '-' + 1][7] = {
    ['0'-'-']={14,17,19,21,25,17,14}, ['1'-'-']={4,12,4,4,4,4,14},
    ['2'-'-']={14,17,1,2,4,8,31},     ['3'-'-']={30,1,1,14,1,1,30},
    ['4'-'-']={2,6,10,18,31,2,2},     ['5'-'-']={31,16,16,30,1,1,30},
    ['6'-'-']={14,16,16,30,17,17,14}, ['7'-'-']={31,1,2,4,8,8,8},
    ['8'-'-']={14,17,17,14,17,17,14}, ['9'-'-']={14,17,17,15,1,1,14},
    [0]={0,0,0,31,0,0,0},             [':'-'-']={0,4,4,0,4,4,0},
    ['A'-'-']={14,17,17,31,17,17,17}, ['D'-'-']={30,17,17,17,17,17,30},
    ['I'-'-']={14,4,4,4,4,4,14},      ['L'-'-']={16,16,16,16,16,16,31},
    ['N'-'-']={17,25,25,21,19,19,17}, ['O'-'-']={14,17,17,17,17,17,14},
    ['P'-'-']={30,17,17,30,16,16,16}, ['R'-'-']={30,17,17,30,20,18,17},
    ['S'-'-']={15,16,16,14,1,1,30},   ['T'-'-']={31,4,4,4,4,4,4},
    ['X'-'-']={17,17,10,4,10,17,17},
};

static void label(uint8_t *base, unsigned stride, unsigned w, unsigned y,
                  const char *text, unsigned size, struct ink ink) {
    unsigned n = 0;
    while (text[n]) ++n;
    unsigned x = ((w - (6*n - 1)*size) / 2) & ~1u;
    for (unsigned i = 0; i < n; ++i, x += 6*size) {
        const uint8_t *glyph = font[text[i] - '-'];
        for (unsigned v = 0; v < 7; ++v) {
            for (unsigned u = 0; u < 5; ++u) {
                if (!(glyph[v] & (16u >> u))) continue;
                for (unsigned j = 0; j < size; ++j) {
                    uint8_t *row = base + (size_t)(y + v*size + j)*stride;
                    fill(row, x + u*size, x + (u+1)*size, ink);
                }
            }
        }
    }
}

/* Two 16-cell silhouettes in the lower margin, independent of the caption. */
static void winter(uint8_t *base, unsigned stride, const struct print_window *p) {
    static const uint16_t deer[] = {
        0x0124,0x00ac,0x0078,0x0020,0x007c,0x003f,0x0070,0x80e0,
        0x7fe0,0x7fe0,0x7fc0,0x6240,0x5240,0x4240,0x4240,0x6360
    };
    static const uint16_t trees[] = {
        0x0010,0x0038,0x007c,0x1038,0x387c,0x7cfe,0x3838,0x7c7c,
        0xfefe,0x39ff,0x7c7c,0xfefe,0x11ff,0x1010,0x1010,0x1010
    };
    unsigned margin = p->height - p->bottom;
    unsigned scale = margin / 24;
    if (scale > p->width / 96) scale = p->width / 96;
    scale &= ~1u;
    unsigned y = p->bottom + (margin - 16*scale) / 2;
    for (unsigned side = 0; side < 2; ++side) {
        const uint16_t *sprite = side ? trees : deer;
        unsigned x = side ? p->width - p->left - 16*scale : p->left;
        struct ink ink = side ? (struct ink){93,121,99} : (struct ink){85,108,154};
        for (unsigned v = 0; v < 16; ++v) {
            for (unsigned u = 0; u < 16; ++u) {
                if (!(sprite[v] & (0x8000u >> u))) continue;
                for (unsigned j = 0; j < scale; ++j) {
                    uint8_t *row = base + (size_t)(y + v*scale + j)*stride;
                    fill(row, x + u*scale, x + (u+1)*scale, ink);
                }
            }
        }
    }
}

static void imprint(uint8_t *base, unsigned stride, const struct print_window *p,
                    const struct print_options *opts) {
    unsigned margin = p->height - p->bottom;
    unsigned unit = margin / 34;
    if (unit > p->width / 180) unit = p->width / 180;
    unit &= ~1u;
    unsigned center = p->bottom + margin / 2;
    int dated = opts->caption == BRAND_DATE;
    int dark = opts->paper == BLACK || opts->paper == SLATE;
    struct ink ink = dark ? paper[WHITE] : paper[BLACK];
    struct ink red = {91,112,178};
    label(base, stride, p->width, center - (dated ? 12 : 7)*unit,
          sheets[opts->format].brand, 2*unit, opts->paper == WINTER ? red : ink);
    if (dated) {
        char date[] = "0000-00-00";
        unsigned value = opts->date;
        for (int i = 9; i >= 0; --i) {
            if (date[i] == '-') continue;
            date[i] = (char)('0' + value % 10);
            value /= 10;
        }
        label(base, stride, p->width, center + 6*unit, date, unit, ink);
    }
}

int xh2s_print422(uint8_t *pixels, size_t capacity, uint32_t stride,
                  uint32_t width, uint32_t height,
                  const struct print_options *opts, struct print_window *out) {
    if (!pixels || !opts || !out || opts->paper > WINTER ||
        opts->caption > BRAND_DATE || opts->silver > 1 ||
        (opts->caption == BRAND_DATE && !valid_date(opts->date)) ||
        !still_size(width, height) || stride % 16 || stride < width*2 ||
        (uint64_t)(height-1)*stride + width*2 > capacity ||
        !xh2s_layout(width, height, opts->format, out)) return 0;

    uint8_t *base = pixels + (size_t)out->y*stride + 2*out->x;
    struct ink color = paper[opts->paper];
    uint32_t seed = 17;
    for (unsigned y = 0; y < out->height; ++y) {
        uint8_t *row = base + (size_t)y*stride;
        if (y < out->top || y >= out->bottom) {
            fill(row, 0, out->width, color);
        } else {
            fill(row, 0, out->left, color);
            fill(row, out->right, out->width, color);
            if (opts->silver) silver(row, out->left, out->right, &seed);
        }
    }
    if (opts->paper == WINTER) winter(base, stride, out);
    if (opts->caption != BLANK) imprint(base, stride, out, opts);
    return 1;
}
