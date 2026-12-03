"""NVIDIA DeepStream 7.1 GStreamer Pipeline Blueprint (Requires Linux + NVIDIA GPU).

This script connects DeepStream's PGIE (vehicle detector), nvtracker (NvDCF),
SGIE (vehicle color classifier), and nvdsanalytics (line crossing) to the same
PostgreSQL `vehicle_events` table used by the local CPU pipeline.

Status:
    Prepared for execution on a compatible NVIDIA GPU host or cloud GPU VM.
    Cannot run on Windows 10 Home / Intel HD 520 hardware without an NVIDIA GPU.
"""

from datetime import datetime, timezone
import logging
import os
from pathlib import Path
import sys
import uuid

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CPU_PIPELINE_DIR = PROJECT_ROOT / "ai-engine" / "cpu-pipeline"
sys.path.insert(0, str(CPU_PIPELINE_DIR))

from db_writer import AsyncDatabaseWriter  # noqa: E402
from line_counter import VehicleCrossingEvent  # noqa: E402

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("deepstream-pipeline")

DEEPSTREAM_DIR = Path(__file__).resolve().parent
CONFIGS_DIR = DEEPSTREAM_DIR / "configs"


def _require_deepstream_runtime():
    """Verify GStreamer and NVIDIA DeepStream Python bindings are present."""
    try:
        import gi

        gi.require_version("Gst", "1.0")
        from gi.repository import GLib, Gst  # type: ignore
        import pyds  # type: ignore

        return Gst, GLib, pyds
    except ImportError as exc:
        raise RuntimeError(
            "NVIDIA DeepStream Python bindings (pyds / Gst) are not installed on this host. "
            "Run this script inside an NVIDIA DeepStream 7.1 Linux GPU environment "
            "(Ubuntu 22.04 + CUDA 12.6 + TensorRT 10.4 + compatible NVIDIA GPU). "
            "For local CPU development, use ai-engine/cpu-pipeline/run_pipeline.py."
        ) from exc


def _extract_vehicle_color(obj_meta, pyds) -> str:
    """Read secondary classifier label from DeepStream NvDsClassifierMeta."""
    l_cls = obj_meta.classifier_meta_list
    while l_cls is not None:
        cls_meta = pyds.NvDsClassifierMeta.cast(l_cls.data)
        l_label = cls_meta.label_info_list
        if l_label is not None:
            label_info = pyds.NvDsLabelInfo.cast(l_label.data)
            if label_info.result_label:
                return str(label_info.result_label)
        l_cls = l_cls.next
    return "Other"


def build_and_run() -> int:
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    Gst, GLib, pyds = _require_deepstream_runtime()
    Gst.init(None)

    rtsp_url = os.getenv("RTSP_URL", "rtsp://localhost:8554/traffic")
    session_id = f"ds-{uuid.uuid4().hex[:13]}"
    counted_keys: set[tuple[int, str]] = set()

    dsn = AsyncDatabaseWriter.build_dsn(
        host=os.getenv("POSTGRES_HOST", "localhost"),
        port=int(os.getenv("POSTGRES_PORT", "5432")),
        dbname=os.getenv("POSTGRES_DB", "vehicle_analytics"),
        user=os.getenv("POSTGRES_USER", "vehicle_user"),
        password=os.getenv("POSTGRES_PASSWORD", ""),
    )
    db_writer = AsyncDatabaseWriter(dsn=dsn, session_id=session_id, source_mode="deepstream")
    db_writer.start()

    pipeline_desc = (
        f"rtspsrc location={rtsp_url} protocols=tcp latency=100 ! "
        "rtph264depay ! h264parse ! nvv4l2decoder ! "
        "mux.sink_0 nvstreammux name=mux batch-size=1 width=1280 height=720 live-source=1 ! "
        f"nvinfer config-file-path={CONFIGS_DIR / 'dstest_pgie_vehicle_detector.txt'} ! "
        "nvtracker ll-lib-file=/opt/nvidia/deepstream/deepstream/lib/libnvds_nvdcf.so "
        f"ll-config-file={CONFIGS_DIR / 'config_tracker_NvDCF_perf.yml'} ! "
        f"nvinfer config-file-path={CONFIGS_DIR / 'dstest_sgie_vehicle_color.txt'} ! "
        f"nvdsanalytics name=analytics config-file={CONFIGS_DIR / 'config_nvdsanalytics.txt'} ! "
        "fakesink sync=false"
    )
    pipeline = Gst.parse_launch(pipeline_desc)
    analytics = pipeline.get_by_name("analytics")
    src_pad = analytics.get_static_pad("src")

    def analytics_pad_probe(_pad, info, _u_data):
        gst_buffer = info.get_buffer()
        if not gst_buffer:
            return Gst.PadProbeReturn.OK

        batch_meta = pyds.gst_buffer_get_nvds_batch_meta(hash(gst_buffer))
        l_frame = batch_meta.frame_meta_list
        while l_frame is not None:
            frame_meta = pyds.NvDsFrameMeta.cast(l_frame.data)
            l_obj = frame_meta.obj_meta_list
            while l_obj is not None:
                obj_meta = pyds.NvDsObjectMeta.cast(l_obj.data)
                l_user = obj_meta.obj_user_meta_list
                while l_user is not None:
                    user_meta = pyds.NvDsUserMeta.cast(l_user.data)
                    if user_meta.base_meta.meta_type == pyds.nvds_get_user_meta_type(
                        "NVIDIA.DSANALYTICSOBJ.USER_META"
                    ):
                        ds_obj = pyds.NvDsAnalyticsObjInfo.cast(user_meta.user_meta_data)
                        for direction in ds_obj.lcStatus:
                            if direction not in ("Incoming", "Outgoing"):
                                continue
                            key = (int(obj_meta.object_id), str(direction))
                            if key in counted_keys:
                                continue
                            counted_keys.add(key)
                            event = VehicleCrossingEvent(
                                tracking_id=int(obj_meta.object_id),
                                vehicle_type=str(obj_meta.obj_label or "Car"),
                                vehicle_color=_extract_vehicle_color(obj_meta, pyds),
                                direction=str(direction),
                                confidence=round(float(obj_meta.confidence), 4),
                                event_timestamp=datetime.now(timezone.utc),
                            )
                            db_writer.enqueue(event)
                    l_user = l_user.next
                l_obj = l_obj.next
            l_frame = l_frame.next
        return Gst.PadProbeReturn.OK

    src_pad.add_probe(Gst.PadProbeType.BUFFER, analytics_pad_probe, None)

    loop = GLib.MainLoop()
    pipeline.set_state(Gst.State.PLAYING)
    logger.info("DeepStream pipeline running (session_id=%s)...", session_id)
    try:
        loop.run()
    except KeyboardInterrupt:
        logger.info("Stopping DeepStream pipeline...")
    finally:
        pipeline.set_state(Gst.State.NULL)
        db_writer.close(timeout=5.0)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(build_and_run())
    except RuntimeError as err:
        logger.error("%s", err)
        raise SystemExit(2)
