import { LiveStreamPanel } from "../components/LiveStreamPanel";

export function StreamPage({ streamStatus }) {
  return (
    <div className="page-stack">
      <LiveStreamPanel streamStatus={streamStatus} />
    </div>
  );
}
