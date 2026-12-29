import express from 'express';
import { StatusCodes } from 'http-status-codes';

const app = express();

app.get('/', (req, res) =>
  res
    .status(StatusCodes.ACCEPTED)
    .json({ status: 'success', message: 'successfully pinged the server' })
);

app.listen();
