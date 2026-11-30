from core.database import Base
from datetime import datetime
from sqlalchemy import Column, DateTime, Integer, String


class Chat_threads(Base):
    __tablename__ = "chat_threads"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    account_id = Column(Integer, index=True, nullable=False)
    username = Column(String, nullable=True)
    status = Column(String, nullable=False)
    last_message = Column(String, nullable=True)
    last_message_at = Column(String, nullable=True)
    unread_support = Column(Integer, nullable=True)
    unread_user = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.now)
    updated_at = Column(DateTime(timezone=True), default=datetime.now, onupdate=datetime.now)