from core.database import Base
from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Integer, String


class Notifications(Base):
    __tablename__ = "notifications"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    audience = Column(String, nullable=False)
    account_id = Column(Integer, index=True, nullable=True)
    title = Column(String, nullable=False)
    body = Column(String, nullable=False)
    kind = Column(String, nullable=True)
    is_read = Column(Boolean, nullable=True)
    link = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.now)
    updated_at = Column(DateTime(timezone=True), default=datetime.now, onupdate=datetime.now)