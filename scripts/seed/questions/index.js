import { pythonQuestions } from './python.js';
import { databasesSqlQuestions } from './databases_sql.js';
import { networksQuestions } from './networks.js';
import { computerArchitectureQuestions } from './computer_architecture.js';
import { spreadsheetsQuestions } from './spreadsheets.js';
import { informationSecurityQuestions } from './information_security.js';
import { htmlCssQuestions } from './html_css.js';
import { algorithmsQuestions } from './algorithms.js';
import { infoMeasurementQuestions } from './info_measurement.js';
import { computerGraphicsQuestions } from './computer_graphics.js';
import { itStartupsQuestions } from './it_startups.js';

export const SEED_QUESTIONS = [
  ...pythonQuestions,
  ...databasesSqlQuestions,
  ...networksQuestions,
  ...computerArchitectureQuestions,
  ...spreadsheetsQuestions,
  ...informationSecurityQuestions,
  ...htmlCssQuestions,
  ...algorithmsQuestions,
  ...infoMeasurementQuestions,
  ...computerGraphicsQuestions,
  ...itStartupsQuestions,
];

export const seedQuestions = SEED_QUESTIONS;
