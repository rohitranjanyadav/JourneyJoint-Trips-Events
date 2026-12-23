import type { Server } from "socket.io";

export async function removeUserFromTripRoom(io: Server | undefined, tripId: string, userId: string): Promise<void> {
  if (!io) return;
  const sockets = await io.in(tripId).fetchSockets();
  await Promise.all(
    sockets
      .filter((socket) => socket.data.userId === userId)
      .map((socket) => socket.leave(tripId)),
  );
}

export async function removeTripRoomSockets(io: Server | undefined, tripId: string): Promise<void> {
  if (!io) return;
  const sockets = await io.in(tripId).fetchSockets();
  await Promise.all(sockets.map((socket) => socket.leave(tripId)));
}
