import os
import json
import logging
from typing import Optional, Dict, Any
from datetime import datetime
import firebase_admin
from firebase_admin import credentials, firestore, auth
from app.config import settings

logger = logging.getLogger(__name__)

class FirebaseManager:
    _instance: Optional["FirebaseManager"] = None
    _db: Optional[firestore.firestore.Client] = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(FirebaseManager, cls).__new__(cls)
            cls._instance._initialize()
        return cls._instance

    def _initialize(self):
        try:
            if not firebase_admin._apps:
                cred_path = settings.FIREBASE_CREDENTIALS_PATH
                if cred_path and os.path.exists(cred_path):
                    cred = credentials.Certificate(cred_path)
                    firebase_admin.initialize_app(cred)
                    logger.info("Firebase Admin initialized with service account certificate.")
                else:
                    logger.warning("Firebase credentials not found or unconfigured. Initializing in mock/offline mode for local dev.")
                    self._db = None
                    return
            self._db = firestore.client()
            logger.info("Cloud Firestore client initialized successfully.")
        except Exception as e:
            logger.error(f"Error initializing Firebase Admin SDK: {e}")
            self._db = None

    @property
    def db(self) -> Optional[firestore.firestore.Client]:
        return self._db

firebase_manager = FirebaseManager()

def get_firestore_db():
    return firebase_manager.db

def record_paper_trade(trade_dict: Dict[str, Any]) -> bool:
    """Records executed paper trade in Firestore 'paper_trades' collection if connected."""
    db = get_firestore_db()
    if not db:
        return False
    try:
        trade_id = trade_dict.get("id", f"trade_{datetime.utcnow().timestamp()}")
        db.collection("paper_trades").document(trade_id).set(trade_dict, merge=True)
        return True
    except Exception as e:
        logger.error(f"Failed to record paper trade in Firestore: {e}")
        return False

def record_live_order(order_dict: Dict[str, Any]) -> bool:
    """Records live broker order in Firestore 'live_orders' collection if connected."""
    db = get_firestore_db()
    if not db:
        return False
    try:
        order_id = order_dict.get("order_id", f"live_{datetime.utcnow().timestamp()}")
        db.collection("live_orders").document(order_id).set(order_dict, merge=True)
        return True
    except Exception as e:
        logger.error(f"Failed to record live order in Firestore: {e}")
        return False

def record_audit_log(event_type: str, details: Dict[str, Any]) -> bool:
    """Writes regulatory and risk events to Firestore 'audit_logs' collection."""
    db = get_firestore_db()
    if not db:
        return False
    try:
        log_entry = {
            "event_type": event_type,
            "details": details,
            "timestamp": datetime.utcnow().isoformat()
        }
        db.collection("audit_logs").add(log_entry)
        return True
    except Exception as e:
        logger.error(f"Failed to write audit log to Firestore: {e}")
        return False

