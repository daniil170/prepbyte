export const TOPIC_GROUPS = Object.freeze({
  PYTHON: { id: 'python', label: 'Программирование на Python' },
  DATABASES_SQL: { id: 'databases_sql', label: 'Базы данных и SQL' },
  NETWORKS: { id: 'networks', label: 'Компьютерные сети' },
  COMPUTER_ARCHITECTURE: {
    id: 'computer_architecture',
    label: 'Архитектура компьютеров',
  },
  SPREADSHEETS: { id: 'spreadsheets', label: 'Электронные таблицы' },
  INFORMATION_SECURITY: {
    id: 'information_security',
    label: 'Информационная безопасность',
  },
  WEB_TECHNOLOGIES: {
    id: 'web_technologies',
    label: 'Веб-технологии и графика',
  },
});

export const TOPICS = Object.freeze([
  {
    id: 'python_loops',
    label: 'Циклы и условия в Python',
    group: 'python',
  },
  {
    id: 'python_functions',
    label: 'Функции и структуры данных в Python',
    group: 'python',
  },
  {
    id: 'algorithms_data_structures',
    label: 'Алгоритмы, графы и структуры данных',
    group: 'python',
  },
  {
    id: 'sql_queries',
    label: 'Основные SQL-запросы (SELECT, WHERE, ORDER BY)',
    group: 'databases_sql',
  },
  {
    id: 'sql_joins',
    label: 'Связи таблиц и объединения (JOIN, GROUP BY)',
    group: 'databases_sql',
  },
  {
    id: 'network_protocols',
    label: 'Сетевые протоколы и модель OSI/TCP-IP',
    group: 'networks',
  },
  {
    id: 'network_addressing',
    label: 'IP-адресация и маски подсетей',
    group: 'networks',
  },
  {
    id: 'cpu_memory',
    label: 'Процессор и память компьютера',
    group: 'computer_architecture',
  },
  {
    id: 'number_systems',
    label: 'Системы счисления и логические операции',
    group: 'computer_architecture',
  },
  {
    id: 'info_measurement',
    label: 'Измерение и кодирование информации',
    group: 'computer_architecture',
  },
  {
    id: 'spreadsheet_formulas',
    label: 'Формулы и функции электронных таблиц',
    group: 'spreadsheets',
  },
  {
    id: 'spreadsheet_charts',
    label: 'Диаграммы и фильтрация данных',
    group: 'spreadsheets',
  },
  {
    id: 'security_basics',
    label: 'Основы информационной безопасности',
    group: 'information_security',
  },
  {
    id: 'cryptography_basics',
    label: 'Криптография и защита данных',
    group: 'information_security',
  },
  {
    id: 'html_css',
    label: 'Основы HTML и CSS верстки',
    group: 'web_technologies',
  },
  {
    id: 'web_technologies',
    label: 'Веб-разработка и клиент-сервер',
    group: 'web_technologies',
  },
  {
    id: 'computer_graphics',
    label: 'Компьютерная графика и 3D-моделирование',
    group: 'web_technologies',
  },
  {
    id: 'it_startups',
    label: 'IT-стартапы и цифровая грамотность',
    group: 'web_technologies',
  },
]);

const TOPICS_BY_ID = new Map(TOPICS.map((topic) => [topic.id, topic]));

export function listTopics() {
  return [...TOPICS];
}

export function getTopicById(id) {
  return TOPICS_BY_ID.get(id) || null;
}

export function getTopicLabel(id) {
  const topic = getTopicById(id);
  return topic ? topic.label : '';
}

export function isValidTopic(id) {
  return TOPICS_BY_ID.has(id);
}

/**
 * Automatically infers an ENT Informatics topic based on question text and options.
 * Checks primary stem separately where distractors (e.g. "Диаграмма Ганта" in a Business Model Canvas question)
 * would otherwise cause misclassification.
 *
 * @param {string} text - Question text
 * @param {string[]} [options=[]] - Option texts
 * @returns {string} Inferred topic ID
 */
export function detectQuestionTopic(text = '', options = []) {
  const safeText = String(text || '').toLowerCase();
  const safeOptions = Array.isArray(options) ? options.join(' ').toLowerCase() : '';
  const combined = `${safeText} ${safeOptions}`;

  // 0. IT-startups & digital business models (check BEFORE charts because distractors often mention Gantt charts)
  if (
    /(business model canvas|шаблон бизнес-модели|остервальдер|стартап|краудфандинг|венчурн|mvp\b|swot-матриц|маркетплейс|e-gov|egov|электронное правительство)/i.test(
      combined
    )
  ) {
    return 'it_startups';
  }

  // 1. Computer graphics & 3D modeling (vector/raster, RGB/CMYK, Blender)
  if (
    /(растров[а-я]* график|векторн[а-я]* график|фрактальн|3d|blender|полигон|рендеринг|вершин[а-я]* координат|svg\b|cdr\b|tiff\b|cmyk\b|rgb\b|dpi\b|глубина цвета)/i.test(
      combined
    )
  ) {
    return 'computer_graphics';
  }

  // 2. SQL joins & relations
  if (
    /(join\b|group by\b|inner join|left join|right join|having\b|связи таблиц|связь между таблицами|один ко многим|многие ко многим)/i.test(
      combined
    )
  ) {
    return 'sql_joins';
  }

  // 3. SQL queries & database fundamentals
  if (
    /(select\b|insert\b|update\b|delete\b|drop table|truncate\b|order by|субд|реляционн|первичный ключ|primary key|foreign key|нормализаци|структуры самой таблицы)/i.test(
      combined
    )
  ) {
    return 'sql_queries';
  }

  // 4. HTML / CSS
  if (
    /(html\b|css\b|flexbox|box model|селектор|<h[1-6]>|<head>|<title>|<table>|<tr>|<th>|<article>|<aside>|<header>|<div>|<span>|border-collapse|text-align|display:\s*grid)/i.test(
      combined
    )
  ) {
    return 'html_css';
  }

  // 5. Network addressing
  if (
    /(ip-адрес|ip адрес|ipv4|ipv6|cidr|маск[а-я]* подсет|подсет|mac-адрес|mac адрес|адрес из 48 бит|сетевой карте|сетевая карта|шлюз|dhcp)/i.test(
      combined
    )
  ) {
    return 'network_addressing';
  }

  // 6. Network protocols & topology
  if (
    /(сетев|сеть|osi\b|tcp\b|udp\b|роутер|маршрутизатор|коммутатор|switch\b|dns\b|wi-fi|bluetooth|pan\b|lan\b|wan\b|сниффинг|топологи|протокол)/i.test(
      combined
    )
  ) {
    return 'network_protocols';
  }

  // 7. Web technologies & client-server
  if (
    /(web\b|веб|браузер|клиент-сервер|http\b|https\b|url\b|домен|веб-сервер|хостинг|api\b|rest\b)/i.test(
      combined
    )
  ) {
    return 'web_technologies';
  }

  // 8. Spreadsheets - Formulas
  if (
    /(excel|электронн[а-я]* таблиц|ячейк|впр|vlookup|sum\(|average\(|суммесли|счётесли|счетесли|корень\(|округл\(|\$[a-z]\$\d|=если\()/i.test(
      combined
    ) ||
    combined.includes('копировании формулы')
  ) {
    return 'spreadsheet_formulas';
  }

  // 9. Spreadsheets - Charts & filtering (match primary stem, not arbitrary options)
  if (
    /(диаграмм|автофильтр|сводн[а-я]* таблиц|условн[а-я]* форматирован)/i.test(
      safeText
    )
  ) {
    return 'spreadsheet_charts';
  }

  // 10. Cryptography
  if (
    /(шифрован|хэш|криптографи|эцп|симметричн|асимметричн|rsa\b|aes\b|des\b|sha-)/i.test(
      combined
    )
  ) {
    return 'cryptography_basics';
  }

  // 11. Information security
  if (
    /(безопасност|парол|вирус|атак|уязвимост|firewall|брандмауэр|межсетевой экран|фишинг|вредоносн|троян|биометрическ|аутентификац|2fa)/i.test(
      combined
    )
  ) {
    return 'security_basics';
  }

  // 12. Algorithms & data structures
  if (
    /(сортировк|пузырьков|бинарн[а-я]* поиск|линейн[а-я]* поиск|сложност[ьи]|o\(n|o\(log|граф|взвешенн[а-я]*|дерев|стек(?=$|[^а-яё])|очеред|блок-схем|алгоритм)/i.test(
      combined
    )
  ) {
    return 'algorithms_data_structures';
  }

  // 13. Information measurement & encoding
  if (
    /((?:^|[\s.,:;(\d])бит(?=$|[^а-яё])|байт|килобайт|мегабайт|кбайт|мбайт|кодиров|ascii|utf-8|unicode|количество информации|объём звуков|частота дискретизац)/i.test(
      combined
    )
  ) {
    return 'info_measurement';
  }

  // 14. CPU & Memory / Hardware
  if (
    /(процессор|памят|озу|ram\b|rom\b|кэш|шина|pci express|pcie|материнск|северный мост|южный мост|фон нейман|bios|регистр|жесткий диск|ssd|hdd|sata|thunderbolt|тактов|разрядност|периферийн|планировщик задач|open source)/i.test(
      combined
    )
  ) {
    return 'cpu_memory';
  }

  // 15. Number systems & Boolean logic
  if (
    /(двоичн|шестнадцатеричн|восьмеричн|систем[а-я]* счисления|конъюнкци|дизъюнкци|инверси|вентил|логическ|булев|таблиц[а-я]* истинности|xor\b|эквиваленц|закон противоречия|исключённого третьего)/i.test(
      combined
    ) ||
    /[₀-₉]/.test(combined) ||
    /[∧∨¬]/.test(combined)
  ) {
    return 'number_systems';
  }

  // 16. Python loops
  if (/(for\s+|while\s+|range\(|цикл|итераци|break\b|continue\b)/i.test(combined)) {
    return 'python_loops';
  }

  // 17. Python functions & data structures
  if (
    /(python|def\s+|print\(|list\b|dict\b|tuple\b|set\b|lambda\b|elif\b|except\b|import\s+|append\b|len\(|str\(|int\(|float\(|словар|массив|список|функци|кортеж|рекурси)/i.test(
      combined
    ) ||
    combined.includes('.split(')
  ) {
    return 'python_functions';
  }

  // Fallback default topic
  return 'cpu_memory';
}
