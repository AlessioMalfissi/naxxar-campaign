import 'dotenv/config';

import { loadConfig } from '../src/config.js';
import { connectToMongo } from '../src/db.js';

const run = async () => {
    const config = loadConfig();

    if (config.inMemoryDb) {
        throw new Error('DEV_IN_MEMORY_DB=1 is set; unset it to check a real MongoDB connection.');
    }

    const db = await connectToMongo({ uri: config.mongoUri, dbName: config.mongoDb });

    try {
        const ping = await db.client.db(db.databaseName).command({ ping: 1 });
        const collections = await db.client.db(db.databaseName).listCollections().toArray();
        const names = collections.map((collection) => collection.name).sort();

        console.log(`MONGODB_DB: ${config.mongoDb}`);
        console.log(`Connected database: ${db.databaseName}`);
        console.log(`Ping: ${ping.ok === 1 ? 'ok' : JSON.stringify(ping)}`);
        console.log(`Collections: ${names.length === 0 ? '(none yet)' : names.join(', ')}`);

        if (db.databaseName !== config.mongoDb) {
            throw new Error(`Expected database "${config.mongoDb}" but the driver selected "${db.databaseName}".`);
        }
    } finally {
        await db.client.close();
    }
};

run().catch((error) => {
    console.error(error.message ?? error);
    process.exitCode = 1;
});
