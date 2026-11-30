from core.database import Base
from datetime import datetime
from sqlalchemy import Column, DateTime, Integer, String


class Visitor_logs(Base):
    __tablename__ = "visitor_logs"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    ip_address = Column(String, nullable=False)
    account_id = Column(Integer, index=True, nullable=True)
    username = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    event = Column(String, nullable=False)
    path = Column(String, nullable=True)
    visit_count = Column(Integer, nullable=True)
    last_seen_at = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.now)
    updated_at = Column(DateTime(timezone=True), default=datetime.now, onupdate=datetime.now)