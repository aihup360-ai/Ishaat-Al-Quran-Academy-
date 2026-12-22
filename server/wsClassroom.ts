import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import { authenticateCookieHeader } from './auth';
import { db } from './db';

interface RoomPeer {
  ws: WebSocket;
  userId: number;
  name: string;
  role: string;
}

export function attachClassroomWebSocket(wss: WebSocketServer) {
  const rooms = new Map<string, Map<number, RoomPeer>>();

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const authUser = authenticateCookieHeader(req.headers.cookie);
    if (!authUser || authUser.accountStatus === 'suspended') {
      try {
        ws.send(JSON.stringify({ type: 'error', error: 'Authentication required.' }));
      } catch {
        // Ignore send errors on closing socket
      }
      ws.close(4001, 'Authentication required');
      return;
    }

    let joinedRoom: string | null = null;
    const verifiedUserId = authUser.id;
    const verifiedName = authUser.fullName;
    const verifiedRole = authUser.activeMode;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          roomId?: string;
          targetUserId?: number;
          payload?: unknown;
          text?: string;
        };

        if (msg.type === 'join' && msg.roomId) {
          const match = /^class-(\d+)$/.exec(String(msg.roomId).trim());
          if (!match) {
            ws.send(JSON.stringify({ type: 'error', error: 'Invalid room ID.' }));
            return;
          }
          const classSessionId = Number(match[1]);
          const session = db
            .prepare(
              `SELECT cs.id, st.user_id AS student_user_id, t.user_id AS teacher_user_id
               FROM class_sessions cs
               JOIN students st ON st.id = cs.student_id
               JOIN teachers t ON t.id = cs.teacher_id
               WHERE cs.id = ?`
            )
            .get(classSessionId) as
            | { id: number; student_user_id: number; teacher_user_id: number }
            | undefined;

          if (
            !session ||
            (verifiedUserId !== session.student_user_id &&
              verifiedUserId !== session.teacher_user_id &&
              verifiedRole !== 'admin')
          ) {
            ws.send(
              JSON.stringify({
                type: 'error',
                error: 'You are not a verified participant in this classroom session.',
              })
            );
            ws.close(4003, 'Forbidden');
            return;
          }

          // Leave any prior room cleanly
          if (joinedRoom && rooms.has(joinedRoom)) {
            rooms.get(joinedRoom)!.delete(verifiedUserId);
            if (rooms.get(joinedRoom)!.size === 0) rooms.delete(joinedRoom);
          }

          joinedRoom = `class-${classSessionId}`;
          if (!rooms.has(joinedRoom)) rooms.set(joinedRoom, new Map());
          const room = rooms.get(joinedRoom)!;
          room.set(verifiedUserId, {
            ws,
            userId: verifiedUserId,
            name: verifiedName,
            role: verifiedRole,
          });

          const peerList = Array.from(room.values()).map((p) => ({
            userId: p.userId,
            name: p.name,
            role: p.role,
          }));
          for (const p of room.values()) {
            if (p.ws.readyState === p.ws.OPEN) {
              p.ws.send(JSON.stringify({ type: 'peers', peers: peerList }));
            }
          }
          return;
        }

        if (!joinedRoom || !rooms.has(joinedRoom)) return;
        const room = rooms.get(joinedRoom)!;

        if (msg.type === 'admit' && verifiedRole === 'student') {
          return;
        }

        const outbound: Record<string, unknown> = {
          type: msg.type,
          fromUserId: verifiedUserId,
        };
        if (msg.payload !== undefined) outbound.payload = msg.payload;
        if (msg.type === 'chat') {
          outbound.senderName = verifiedName;
          outbound.text = String(msg.text || '');
        }

        if (msg.targetUserId && room.has(Number(msg.targetUserId))) {
          const target = room.get(Number(msg.targetUserId))!;
          if (target.ws.readyState === target.ws.OPEN) {
            target.ws.send(JSON.stringify(outbound));
          }
        } else {
          for (const p of room.values()) {
            if (p.userId !== verifiedUserId && p.ws.readyState === p.ws.OPEN) {
              p.ws.send(JSON.stringify(outbound));
            }
          }
        }
      } catch {
        // Ignore malformed signaling messages
      }
    });

    ws.on('close', () => {
      if (joinedRoom && rooms.has(joinedRoom)) {
        const room = rooms.get(joinedRoom)!;
        room.delete(verifiedUserId);
        const peerList = Array.from(room.values()).map((p) => ({
          userId: p.userId,
          name: p.name,
          role: p.role,
        }));
        for (const p of room.values()) {
          if (p.ws.readyState === p.ws.OPEN) {
            p.ws.send(JSON.stringify({ type: 'peers', peers: peerList }));
          }
        }
        if (room.size === 0) rooms.delete(joinedRoom);
      }
    });
  });

  return rooms;
}
