from typing import Dict, List
from fastapi import WebSocket
import logging

logger = logging.getLogger(__name__)

class ConnectionManager:
    def __init__(self):
        # Maps userId to their active WebSocket connections
        self.active_connections: Dict[str, List[WebSocket]] = {}
        # Broadcast list for public ticker updates
        self.public_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket, user_id: str = "public"):
        await websocket.accept()
        if user_id == "public":
            self.public_connections.append(websocket)
        else:
            if user_id not in self.active_connections:
                self.active_connections[user_id] = []
            self.active_connections[user_id].append(websocket)
        logger.info(f"WebSocket client connected: user={user_id}")

    def disconnect(self, websocket: WebSocket, user_id: str = "public"):
        if user_id == "public":
            if websocket in self.public_connections:
                self.public_connections.remove(websocket)
        else:
            if user_id in self.active_connections and websocket in self.active_connections[user_id]:
                self.active_connections[user_id].remove(websocket)
                if not self.active_connections[user_id]:
                    del self.active_connections[user_id]
        logger.info(f"WebSocket client disconnected: user={user_id}")

    async def send_personal_message(self, message: dict, user_id: str):
        if user_id in self.active_connections:
            for connection in self.active_connections[user_id]:
                try:
                    await connection.send_json(message)
                except Exception as e:
                    logger.error(f"Error sending WS message to {user_id}: {e}")

    async def broadcast_market_tick(self, tick_data: dict):
        for connection in self.public_connections:
            try:
                await connection.send_json(tick_data)
            except Exception as e:
                logger.error(f"Error broadcasting market tick: {e}")

ws_manager = ConnectionManager()
