"""Virtual line-crossing detector and directional vehicle counter."""

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set, Tuple

from tracker import TrackedVehicle


@dataclass
class VehicleCrossingEvent:
    tracking_id: int
    vehicle_type: str
    vehicle_color: str
    direction: str
    confidence: float
    event_timestamp: datetime
    first_seen_at: Optional[datetime] = None
    last_seen_at: Optional[datetime] = None
    snapshot_filename: Optional[str] = None

    def to_dict(self) -> dict:
        data = asdict(self)
        data["event_timestamp"] = self.event_timestamp.isoformat()
        if self.first_seen_at is not None:
            data["first_seen_at"] = self.first_seen_at.isoformat()
        if self.last_seen_at is not None:
            data["last_seen_at"] = self.last_seen_at.isoformat()
        return data


class VirtualLineCounter:
    """Detects directional virtual-line crossings without duplicate counting."""

    def __init__(
        self,
        line_p1_norm: Tuple[float, float],
        line_p2_norm: Tuple[float, float],
        frame_width: int,
        frame_height: int,
        incoming_side: str = "positive",
    ) -> None:
        self.line_p1 = (
            int(round(line_p1_norm[0] * frame_width)),
            int(round(line_p1_norm[1] * frame_height)),
        )
        self.line_p2 = (
            int(round(line_p2_norm[0] * frame_width)),
            int(round(line_p2_norm[1] * frame_height)),
        )
        self.incoming_side = incoming_side.lower()
        self._last_centroid: Dict[int, Tuple[int, int]] = {}
        self._counted_ids: Set[int] = set()
        self.incoming_count = 0
        self.outgoing_count = 0

    @property
    def total_count(self) -> int:
        return self.incoming_count + self.outgoing_count

    def has_crossed(self, track_id: int) -> bool:
        return track_id in self._counted_ids

    def update(
        self,
        tracks: List[TrackedVehicle],
        track_colors: Dict[int, str],
        now: Optional[datetime] = None,
    ) -> List[VehicleCrossingEvent]:
        """Evaluate tracked vehicles for line crossings and emit unique events."""
        events: List[VehicleCrossingEvent] = []
        ts = now or datetime.now(timezone.utc)

        for trk in tracks:
            curr = trk.centroid
            prev = self._last_centroid.get(trk.track_id)
            self._last_centroid[trk.track_id] = curr

            if prev is None or prev == curr:
                continue
            if trk.track_id in self._counted_ids:
                continue

            direction = self._check_crossing(prev, curr)
            if direction is None:
                continue

            self._counted_ids.add(trk.track_id)
            if direction == "Incoming":
                self.incoming_count += 1
            else:
                self.outgoing_count += 1

            events.append(
                VehicleCrossingEvent(
                    tracking_id=trk.track_id,
                    vehicle_type=trk.vehicle_type,
                    vehicle_color=track_colors.get(trk.track_id, "Other"),
                    direction=direction,
                    confidence=round(float(trk.confidence), 4),
                    event_timestamp=ts,
                    first_seen_at=trk.first_seen_at,
                    last_seen_at=trk.last_seen_at,
                )
            )
        return events

    def _check_crossing(
        self, prev: Tuple[int, int], curr: Tuple[int, int]
    ) -> Optional[str]:
        ax, ay = self.line_p1
        bx, by = self.line_p2
        abx = float(bx - ax)
        aby = float(by - ay)
        ab_len_sq = abx * abx + aby * aby
        if ab_len_sq <= 1e-6:
            return None

        d1 = abx * (prev[1] - ay) - aby * (prev[0] - ax)
        d2 = abx * (curr[1] - ay) - aby * (curr[0] - ax)

        if d1 == 0.0:
            return None
        if not ((d1 < 0.0 <= d2) or (d1 > 0.0 >= d2)):
            return None

        # Parametric intersection point along prev -> curr
        t = d1 / (d1 - d2)
        ix = prev[0] + t * (curr[0] - prev[0])
        iy = prev[1] + t * (curr[1] - prev[1])

        # Projection along finite virtual line segment A -> B
        u = ((ix - ax) * abx + (iy - ay) * aby) / ab_len_sq
        if u < 0.0 or u > 1.0:
            return None

        crossed_to_positive = d1 < 0.0 <= d2
        if self.incoming_side == "positive":
            return "Incoming" if crossed_to_positive else "Outgoing"
        return "Outgoing" if crossed_to_positive else "Incoming"
