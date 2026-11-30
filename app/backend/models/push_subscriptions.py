from core.database import Base
from datetime import datetime
from sqlalchemy import Column, DateTime, Integer, String


class Push_subscriptions(Base):
    __tablename__ = "push_subscriptions"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    account_id = Column(Integer, index=True, nullable=True)
    role = Column(String, nullable=True)
    endpoint = Column(String, nullable=False)
    p256dh = Column(String, nullable=True)
    auth_secret = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.now)
    updated_at = Column(DateTime(timezone=True), default=datetime.now, onupdate=datetime.now)