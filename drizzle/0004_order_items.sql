CREATE TABLE "order_items" (
	"payment_id" text NOT NULL,
	"stripe_line_item_id" text NOT NULL,
	"position" integer NOT NULL,
	"product_id" text,
	"name" text,
	"quantity" integer,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	CONSTRAINT "order_items_payment_id_stripe_line_item_id_pk" PRIMARY KEY("payment_id","stripe_line_item_id")
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_payment_id_payments_stripe_payment_intent_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("stripe_payment_intent_id") ON DELETE no action ON UPDATE no action;