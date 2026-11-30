from core.database import Base
from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Integer, String


class Withdrawal_methods(Base):
    __tablename__ = "withdrawal_methods"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    name = Column(String, nullable=False)
    kind = Column(String, nullable=False)
    field_label = Column(String, nullable=True)
    field_hint = Column(String, nullable=True)
    address_label = Column(String, nullable=True)
    address_value = Column(String, nullable=True)
    instructions = Column(String, nullable=True)
    icon_key = Column(String, nullable=True)
    deposit_enabled = Column(Boolean, nullable=True)
    withdraw_enabled = Column(Boolean, nullable=True)
    enabled = Column(Boolean, nullable=True)
    sort_order = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.now)
    updated_at = Column(DateTime(timezone=True), default=datetime.now, onupdate=datetime.now)