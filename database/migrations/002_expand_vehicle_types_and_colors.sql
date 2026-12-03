-- Migration 002: Expand vehicle_type CHECK constraint for Bicycle
-- and vehicle_color CHECK constraint for Brown (non-destructive).

ALTER TABLE vehicle_events
    DROP CONSTRAINT IF EXISTS vehicle_events_vehicle_type_check;

ALTER TABLE vehicle_events
    ADD CONSTRAINT vehicle_events_vehicle_type_check
    CHECK (vehicle_type IN ('Car', 'Motorcycle', 'Bicycle', 'Bus', 'Truck', 'Other'));

ALTER TABLE vehicle_events
    DROP CONSTRAINT IF EXISTS vehicle_events_vehicle_color_check;

ALTER TABLE vehicle_events
    ADD CONSTRAINT vehicle_events_vehicle_color_check
    CHECK (vehicle_color IN ('White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Brown', 'Other'));
