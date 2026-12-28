#ifndef XH2S_POSE_H
#define XH2S_POSE_H
#include <stdint.h>

/* Caller snapshots the selection and display state at frame start. */
enum pose_state {
    POSE_LIVE = 1, POSE_MENU = 2, POSE_HALF_PRESS = 4, POSE_FULL_PRESS = 8
};
struct pose_view {
    uint8_t choice, mirror, opacity, state;
};
/* Zero-initialize for off. Choices are one-based in scene order.
 * The menu owns this history. Selecting zero retains the recent choices. */
struct pose_selection {
    uint8_t choice, recent[3];
};
int pose_select(struct pose_selection *selection, unsigned choice);

struct pose_run {
    uint16_t left, right; /* Half-open white stroke, opacity from the view. */
};

/* Returns the number of disjoint runs, zero for a blank row or invalid view,
 * -1 if storage is insufficient (discard the row). No framebuffer access. */
int pose_row(const struct pose_view *view, unsigned width, unsigned height,
             unsigned row, struct pose_run *out, unsigned capacity);
#endif
