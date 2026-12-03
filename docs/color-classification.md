# Vehicle Color Classification (Phase 4)

## Approach (Local CPU Pipeline)

Because the local development machine has no NVIDIA GPU, color estimation is implemented using lightweight OpenCV image processing in [color_classifier.py](../ai-engine/cpu-pipeline/color_classifier.py) rather than running an additional deep neural network alongside YOLOv8n.

### Pipeline Steps
1. **Inner ROI Cropping (`extract_inner_roi`):** Trims `22%` horizontally and `20%` vertically from the outer YOLO bounding box to exclude surrounding road asphalt, lane markings, and under-car shadows.
2. **Preprocessing:** Resizes the cropped ROI to `32x32` and applies a `3x3` Gaussian blur to reduce H.264 compression artifacts.
3. **HSV Color-Space Analysis:**
   - **Chromatic vs. Achromatic separation:** Pixels with `Saturation >= 52` and `Value >= 40` are treated as chromatic. If at least `22%` of ROI pixels are chromatic, the dominant Hue (`0..179` in OpenCV HSV) and Value map to `Red`, `Brown`, `Yellow`, `Green`, `Blue`, or `Other`.
   - **Achromatic brightness mapping:** Otherwise, the 70th-percentile Value (`V`) classifies `White` (`>= 195`), `Silver` (`135–194`), `Gray` (`65–134`), or `Black` (`< 65`), preventing dark windshields from overpowering light paintwork.
4. **Temporal Smoothing (`classify_track`):** Maintains a sliding window of up to 12 color estimates per tracking ID and selects the majority vote.

---

## Limitations & Important Notes

- **Color classification is an estimate**, not ground truth.
- Accuracy can be affected by:
  - Sunlight glare, overcast conditions, or night/headlight illumination.
  - Heavy tree/building shadows across the vehicle roof or hood.
  - Camera automatic white balance and color tint.
  - Low bitrate RTSP/MP4 compression.
- **Future GPU Upgrade (Phase 10):** On NVIDIA GPU hardware, NVIDIA DeepStream can replace this heuristic with a dedicated secondary inference engine (SGIE) trained specifically on vehicle body colors (`VehicleColorNet`).
