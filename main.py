import asyncio
import re
import psycopg2
from telethon import TelegramClient
import os
from dotenv import load_dotenv
from pathlib import Path

load_dotenv()

DB_CONFIG = {
    "dbname": "beer-description",
    "user": "postgres",
    "password": "ertyUI123",
    "host": "localhost",
    "port": "5432"
}

API_ID = 1434050
API_HASH = "49b3fe1da1a5eb8e649dc28efff5a9b9"
PHONE_NUMBER = "+79934279989"

CHANNEL_ID = -1001526287946

IMAGES_FOLDER = "beer_images"

PATTERNS = {
    "price_volume": r"≈(\d+)₽\s+за\s+([\d.]+)",
}

class BeerArchiveParser:
    def __init__(self):
        self.client = None
        self.conn = None
        self.create_images_folder()
        self.init_database()

    def create_images_folder(self):
        Path(IMAGES_FOLDER).mkdir(exist_ok=True)
        print(f"Images folder: {IMAGES_FOLDER}")

    def init_database(self):
        try:
            self.conn = psycopg2.connect(**DB_CONFIG)
            self.conn.autocommit = True
            self.create_table()
            print("DB connection established")
        except Exception as e:
            print(f"DB connection error: {e}")
            raise

    def create_table(self):
        with self.conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS "Beers" (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(500) NOT NULL,
                    description TEXT,
                    price DECIMAL(10, 2),
                    volume DECIMAL(5, 2),
                    "apperanceScore" SMALLINT DEFAULT 0 CHECK ("apperanceScore" >= 0 AND "apperanceScore" <= 5),
                    "aromaScore" SMALLINT DEFAULT 0 CHECK ("aromaScore" >= 0 AND "aromaScore" <= 5),
                    "tasteScore" SMALLINT DEFAULT 0 CHECK ("tasteScore" >= 0 AND "tasteScore" <= 5),
                    "aftertasteScore" SMALLINT DEFAULT 0 CHECK ("aftertasteScore" >= 0 AND "aftertasteScore" <= 5),
                    "imagePath" VARCHAR(500),
                    "telegramMessageId" BIGINT UNIQUE,
                    "telegramDate" TIMESTAMP WITH TIME ZONE,
                    "createdAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                    "updatedAt" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                )
            """)

            cur.execute("""
                CREATE OR REPLACE FUNCTION update_updated_at_column()
                RETURNS TRIGGER AS $$
                BEGIN
                    NEW."updatedAt" = CURRENT_TIMESTAMP;
                    RETURN NEW;
                END;
                $$ language 'plpgsql';
            """)

            cur.execute("""
                DROP TRIGGER IF EXISTS update_beers_updated_at ON "Beers";
                CREATE TRIGGER update_beers_updated_at
                    BEFORE UPDATE ON "Beers"
                    FOR EACH ROW
                    EXECUTE FUNCTION update_updated_at_column();
            """)

            cur.execute("CREATE INDEX IF NOT EXISTS idx_beers_name ON \"Beers\"(name)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_beers_telegram_id ON \"Beers\"(\"telegramMessageId\")")

            print("Table Beers ready")

    async def connect_telegram(self):
        self.client = TelegramClient("beer_archive_session", API_ID, API_HASH)
        await self.client.start(phone=PHONE_NUMBER)
        print("Telegram connected")

    async def download_image(self, message, message_id):
        if not message.photo and not (message.document and message.document.mime_type.startswith("image/")):
            return None

        try:
            date_str = message.date.strftime("%Y%m%d")
            filename = f"beer_{date_str}_{message_id}.jpg"
            filepath = os.path.join(IMAGES_FOLDER, filename)

            if os.path.exists(filepath):
                print(f"Image already exists: {filename}")
                return filepath

            print(f"Downloading image for post {message_id}...")
            await self.client.download_media(message, filepath)

            if os.path.exists(filepath) and os.path.getsize(filepath) > 0:
                print(f"Image saved: {filename}")
                return filepath

            print(f"Image file is empty or missing: {filename}")
            return None

        except Exception as e:
            print(f"Image download error for post {message_id}: {e}")
            return None

    def parse_post(self, text):
        if not text:
            return None

        lines = text.strip().split("\n")
        if not lines:
            return None

        price_volume_match = re.search(PATTERNS["price_volume"], text)
        if not price_volume_match:
            return None

        price = float(price_volume_match.group(1))
        volume = float(price_volume_match.group(2))

        name = lines[0].strip()

        description_lines = []
        price_line_found = False

        for line in lines[1:]:
            if "≈" in line and "₽" in line:
                price_line_found = True
                break

            if line.strip():
                description_lines.append(line.strip())

        if not price_line_found:
            description_lines = []
            for line in lines[1:]:
                if line.strip():
                    description_lines.append(line.strip())

        description = " ".join(description_lines) if description_lines else ""
        description = re.sub(r"\s+", " ", description).strip()

        return {
            "name": name,
            "description": description,
            "price": price,
            "volume": volume
        }

    def save_to_database(self, data, message_id, message_date, image_path=None):
        try:
            with self.conn.cursor() as cur:
                cur.execute(
                    'SELECT id FROM "Beers" WHERE "telegramMessageId" = %s',
                    (message_id,)
                )
                if cur.fetchone():
                    print(f"Post {message_id} already exists, skipping")
                    return False

                cur.execute("""
                    INSERT INTO "Beers"
                    (name, description, price, volume, "imagePath", "telegramMessageId", "telegramDate")
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                """, (
                    data["name"],
                    data["description"],
                    data["price"],
                    data["volume"],
                    image_path,
                    message_id,
                    message_date
                ))

                new_id = cur.fetchone()[0]
                image_status = f"with image {os.path.basename(image_path)}" if image_path else "without image"
                print(f"Saved post {message_id} (DB ID: {new_id}): {data['name']} ({image_status})")
                return True
        except Exception as e:
            print(f"Save error for post {message_id}: {e}")
            return False

    async def parse_channel(self, channel_id=None, limit=None):
        if not self.client:
            await self.connect_telegram()

        target_id = channel_id if channel_id else CHANNEL_ID

        try:
            channel = await self.client.get_entity(target_id)
            print(f"\nChannel: {channel.title}")
            print(f"Mode: {'all messages' if limit is None else f'last {limit} messages'}")
            print("=" * 60)

            total = 0
            saved = 0
            skipped_no_price = 0
            skipped_no_text = 0
            images_downloaded = 0

            async for message in self.client.iter_messages(channel, limit=limit):
                total += 1

                if not message.text:
                    skipped_no_text += 1
                    continue

                data = self.parse_post(message.text)

                if data:
                    image_path = await self.download_image(message, message.id)
                    if image_path:
                        images_downloaded += 1

                    if self.save_to_database(data, message.id, message.date, image_path):
                        saved += 1
                else:
                    skipped_no_price += 1

                if total % 10 == 0:
                    print(f"Progress: total={total}, saved={saved}, images={images_downloaded}")

            print("\nParsing summary:")
            print(f"  Total processed: {total}")
            print(f"  Saved: {saved}")
            print(f"  Images downloaded: {images_downloaded}")
            print(f"  Skipped (no text): {skipped_no_text}")
            print(f"  Skipped (no price): {skipped_no_price}")

        except Exception as e:
            print(f"Parsing error: {e}")
            import traceback
            traceback.print_exc()

    async def close(self):
        if self.client:
            await self.client.disconnect()
        if self.conn:
            self.conn.close()
        print("Connections closed")

async def main():
    parser = BeerArchiveParser()
    try:
        print("Beer Archive - Telegram Parser")
        print("=" * 60)

        await parser.parse_channel(limit=None)

    except KeyboardInterrupt:
        print("\nParsing interrupted by user")
    except Exception as e:
        print(f"\nCritical error: {e}")
    finally:
        await parser.close()

def check_database():
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        with conn.cursor() as cur:
            cur.execute("""
                SELECT COUNT(*) as total,
                       COUNT(CASE WHEN price IS NOT NULL THEN 1 END) as with_price,
                       COUNT(CASE WHEN "imagePath" IS NOT NULL THEN 1 END) as with_images,
                       MIN("telegramDate") as oldest,
                       MAX("telegramDate") as newest
                FROM "Beers"
            """)
            stats = cur.fetchone()

            print("\nDatabase stats:")
            print(f"  Total records: {stats[0]}")
            print(f"  With price: {stats[1]}")
            print(f"  With images: {stats[2]}")
            print(f"  Oldest: {stats[3]}")
            print(f"  Newest: {stats[4]}")

            cur.execute("""
                SELECT id, name, price, volume,
                       CASE WHEN "imagePath" IS NOT NULL THEN 'yes' ELSE 'no' END as has_image,
                       "telegramDate"
                FROM "Beers"
                ORDER BY "telegramDate" DESC
                LIMIT 5
            """)
            rows = cur.fetchall()

            if rows:
                print("\nLast 5 records:")
                for row in rows:
                    date_val = row[5].strftime("%d.%m.%Y") if row[5] else "-"
                    print(f"  {row[0]}. {row[1]} - {row[2]}₽ for {row[3]}l [{row[4]}] ({date_val})")

        conn.close()
    except Exception as e:
        print(f"Database check error: {e}")

if __name__ == "__main__":
    asyncio.run(main())
    check_database()