import express from 'express';
import { StatusCodes } from 'http-status-codes';
import { ServerConfiguration } from './config/server.config.js';

const app = express();

app.get('/', (req, res) =>
  res
    .status(StatusCodes.ACCEPTED)
    .json({ status: 'success', message: 'successfully pinged the server' })
);

app.listen(ServerConfiguration.PORT, () => {
  console.log(`server running on port ${ServerConfiguration.PORT}`);
});
