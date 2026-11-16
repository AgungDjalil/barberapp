PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`service_id` text NOT NULL,
	`barber_id` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`visit_type` text,
	`address` text,
	`location_lat` real,
	`location_lng` real,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_bookings`("id", "customer_id", "service_id", "barber_id", "start_at", "end_at", "status", "created_at", "visit_type", "address", "location_lat", "location_lng") SELECT "id", "customer_id", "service_id", "barber_id", "start_at", "end_at", "status", "created_at", "visit_type", "address", "location_lat", "location_lng" FROM `bookings`;--> statement-breakpoint
DROP TABLE `bookings`;--> statement-breakpoint
ALTER TABLE `__new_bookings` RENAME TO `bookings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;