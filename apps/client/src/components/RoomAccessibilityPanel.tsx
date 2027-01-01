import { Check, LockKeyhole, Users } from "lucide-react";
import { useId } from "react";
import type { Floor, FloorLayout, Member, PlayerRoomAccessibility, RoomEntryStatus } from "@workhard/shared";
import { roomEntryAppearance } from "../room-accessibility";
import { SurfaceHeader } from "./SurfaceHeader";
import "../room-accessibility.css";

interface RoomAccessibilityPanelProps {
  members: Member[];
  floors: Floor[];
  layouts: FloorLayout[];
  selectedUserId: string;
  accessibility: PlayerRoomAccessibility | undefined;
  connected: boolean;
  onPlayerChange: (userId: string) => void;
  onBack: () => void;
  onClose: () => void;
}

export function RoomAccessibilityPanel({ members, floors, layouts, selectedUserId, accessibility, connected, onPlayerChange, onBack, onClose }: RoomAccessibilityPanelProps) {
  const playerInputId = useId();
  const results = connected && accessibility?.userId === selectedUserId ? accessibility.floors : undefined;
  return (
    <aside className="side-panel build-panel" aria-label="Room access">
      <SurfaceHeader className="panel-header" title="Room access" onBack={onBack} onClose={onClose} />
      <div className="panel-scroll build-panel-scroll room-access-panel" aria-busy={!results}>
        <div className="room-access-player">
          <label htmlFor={playerInputId}>Player</label>
          <span role="status">{results ? "" : connected ? "Loading…" : "Reconnecting…"}</span>
          <select id={playerInputId} value={selectedUserId} onChange={(event) => onPlayerChange(event.target.value)}>
            {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </div>
        {floors.map((floor) => {
          const result = results?.find((item) => item.floorId === floor.id);
          const layout = layouts.find((item) => item.floorId === floor.id);
          if (!layout) return null;
          return (
            <section className="build-section" key={floor.id} aria-label={floor.name}>
              <h3>{floor.name}</h3>
              <ul className="room-access-list">
                <li><span>Open areas</span><RoomEntryStatusView status={result && "accessible"} /></li>
                {layout.rooms.map((room) => (
                  <li key={room.id}><span>{room.name}</span><RoomEntryStatusView status={result?.rooms.find((item) => item.roomId === room.id)?.status} /></li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </aside>
  );
}

function RoomEntryStatusView({ status }: { status: RoomEntryStatus | undefined }) {
  if (!status) return <span className="room-entry-status" />;
  const { label, color } = roomEntryAppearance[status];
  const Icon = status === "accessible" ? Check : status === "restricted" ? LockKeyhole : Users;
  return <span className="room-entry-status"><Icon size={16} color={color} aria-hidden="true" />{label}</span>;
}
