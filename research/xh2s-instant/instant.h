#ifndef XH2S_INSTANT_H
#define XH2S_INSTANT_H

#include <stddef.h>
#include <stdint.h>

/* Caller-owned, exclusive JPEG staging surface. Each pair is Y0 Y1 Cb Cr.
 * All dimensions are pixels except stride and capacity, which are bytes.
 * Stride must be a multiple of 16 bytes (eight pixels). */
enum print_format { WIDE, SQUARE, MINI, POLAROID, PANORAMA };
enum print_paper { WHITE, CREAM, BLACK, SLATE, WINTER };
enum print_caption { BLANK, BRAND, BRAND_DATE };

struct print_options {
    uint32_t format, paper, caption, silver;
    uint32_t date; /* YYYYMMDD, e.g. 20261228. Used only with BRAND_DATE. */
};

struct print_window {
    uint32_t x, y, width, height; /* JPEG output window in the original surface */
    uint32_t left, top, right, bottom; /* exposure edges, relative, half-open */
};

/* Both functions return 1 on success. Failure leaves all outputs untouched.
 * The options, output window and pixel storage must be disjoint. */
int xh2s_layout(uint32_t width, uint32_t height, uint32_t format,
                struct print_window *window);

int xh2s_print422(uint8_t *pixels, size_t capacity, uint32_t stride,
                  uint32_t width, uint32_t height,
                  const struct print_options *options, struct print_window *window);

#endif
