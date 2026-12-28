#include "pose.h"

/* 1/32 of an artwork unit. Segments run from top to bottom and (nx,ny)
 * is the left perpendicular with length equal to the stroke radius. */
struct segment {
    int16_t x0, y0, x1, y1;
    int8_t nx, ny;
};
#include "poses.generated.h"

enum { CHOICES = (sizeof first / sizeof *first - 1) / BANDS };

int pose_select(struct pose_selection *selection, unsigned choice)
{
    if (!selection || choice > CHOICES)
        return 0;
    selection->choice = (uint8_t)choice;
    if (choice) {
        int i = 0;
        while (i < 2 && selection->recent[i] != choice)
            ++i;
        for (; i > 0; --i)
            selection->recent[i] = selection->recent[i - 1];
        selection->recent[0] = (uint8_t)choice;
    }
    return 1;
}

static int cap(int dy)
{
    return caps[dy < 0 ? -dy : dy];
}

/* A round-ended segment has two straight sides tangent to its end disks.
 * At each scanline a boundary lies on one disk or between the tangencies.
 * Horizontal segments always take the first or second case. */
static int edge(const struct segment *s, int y, int side)
{
    int offset = y - side * s->ny;
    if (offset <= s->y0)
        return s->x0 - side * cap(y - s->y0);
    if (offset >= s->y1)
        return s->x1 - side * cap(y - s->y1);
    return s->x0 + side * s->nx +
           (s->x1 - s->x0) * (offset - s->y0) / (s->y1 - s->y0);
}

static int pixel(int x, int width, int height)
{
    int p = (width * HEIGHT / 2 + x * height + HEIGHT / 2) / HEIGHT;
    return p < 0 ? 0 : p > width ? width : p;
}

static int insert(struct pose_run *out, int count, unsigned capacity, int left, int right)
{
    int i = 0;
    while (i < count && out[i].right < left)
        ++i;
    int end = i;
    while (end < count && out[end].left <= right) {
        if (out[end].left < left)
            left = out[end].left;
        if (out[end].right > right)
            right = out[end].right;
        ++end;
    }
    if (i == end) {
        if ((unsigned)count == capacity)
            return -1;
        for (int k = count; k > i; --k)
            out[k] = out[k - 1];
    } else {
        for (int k = end; k < count; ++k)
            out[i + 1 + k - end] = out[k];
    }
    out[i] = (struct pose_run){(uint16_t)left, (uint16_t)right};
    return count + 1 - (end - i);
}

int pose_row(const struct pose_view *view, unsigned width, unsigned height,
             unsigned row, struct pose_run *out, unsigned capacity)
{
    if (!view || !out || view->state != POSE_LIVE || !view->opacity || !view->choice ||
        view->choice > CHOICES ||
        !((width == 900 && height == 600) || (width == 1600 && height == 1200)) ||
        row >= height)
        return 0;
    int y = (2 * row + 1) * HEIGHT / (2 * height);
    int band = (view->choice - 1) * BANDS + y / (HEIGHT / BANDS);
    int count = 0;
    for (int k = first[band]; k < first[band + 1]; ++k) {
        const struct segment *s = &segments[active[k]];
        if (y < s->y0 - RADIUS || y > s->y1 + RADIUS)
            continue;
        int left = pixel(edge(s, y, 1), width, height);
        int right = pixel(edge(s, y, -1), width, height);
        if (left < right) {
            count = insert(out, count, capacity, left, right);
            if (count < 0)
                return -1;
        }
    }
    if (view->mirror) {
        for (int i = 0; i < (count + 1) / 2; ++i) {
            int j = count - 1 - i;
            struct pose_run a = out[i], b = out[j];
            out[i] = (struct pose_run){width - b.right, width - b.left};
            out[j] = (struct pose_run){width - a.right, width - a.left};
        }
    }
    return count;
}
