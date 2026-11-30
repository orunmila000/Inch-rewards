from core.database import Base
from datetime import datetime
from sqlalchemy import Column, DateTime, Float, Integer, String


class Accounts(Base):
    __tablename__ = "accounts"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    username = Column(String, nullable=False)
    username_lower = Column(String, nullable=False)
    secret_digest = Column(String, nullable=False)
    role = Column(String, nullable=False)
    balance = Column(Float, nullable=True)
    ip_address = Column(String, nullable=True)
    last_ip = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    status = Column(String, nullable=True)
    last_seen_at = Column(String, nullable=True)
    country = Column(String, nullable=True)
    currency = Column(String, nullable=True)
    nudged_at = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.now)
    updated_at = Column(DateTime(timezone=True), default=datetime.now, onupdate=datetime.now)