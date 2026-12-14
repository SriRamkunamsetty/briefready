import { DECISION_IDS, type DecisionId, type ProjectType } from './schema';

/**
 * The decisions every request should settle before work starts. The list lives in code so a
 * missing decision never depends on the model choosing to notice it.
 */

export interface DecisionDefinition {
  id: DecisionId;
  label: string;
  question: string;
  /** Lower numbers are asked first: what blocks work comes before what polishes it. */
  priority: number;
}

type Overrides = Partial<
  Record<DecisionId, Partial<Pick<DecisionDefinition, 'label' | 'question'>>>
>;

const BASE: Record<DecisionId, DecisionDefinition> = {
  pages: {
    id: 'pages',
    label: 'Scope size',
    question: 'How many pages, screens or items do you need, and which ones?',
    priority: 10,
  },
  features: {
    id: 'features',
    label: 'Features',
    question: 'Which features or functions must it have? Please list them.',
    priority: 20,
  },
  deadline: {
    id: 'deadline',
    label: 'Deadline',
    question: 'What date do you need this finished by?',
    priority: 30,
  },
  contentOwner: {
    id: 'contentOwner',
    label: 'Content owner',
    question: 'Will you provide the text, images and other material, or should we create it?',
    priority: 40,
  },
  doneCriteria: {
    id: 'doneCriteria',
    label: 'Definition of done',
    question: 'What must be true for you to call the project finished?',
    priority: 50,
  },
  budget: {
    id: 'budget',
    label: 'Budget',
    question: 'What is your budget for this project?',
    priority: 60,
  },
  revisions: {
    id: 'revisions',
    label: 'Revisions',
    question: 'How many rounds of changes should be included?',
    priority: 70,
  },
  hosting: {
    id: 'hosting',
    label: 'Hosting, platform or formats',
    question: 'Where will it live or run, and which tools or file formats do you need?',
    priority: 80,
  },
};

const BY_TYPE: Record<ProjectType, Overrides> = {
  website: {
    pages: {
      label: 'Pages',
      question: 'Which pages do you need, for example Home, About, Services, Contact?',
    },
    features: {
      label: 'Features',
      question: 'Should the site have a contact form, booking, payments or a blog?',
    },
    contentOwner: {
      question: 'Will you provide the text and photos, or should we write them?',
    },
    hosting: {
      label: 'Hosting and domain',
      question: 'Do you already have a domain and hosting, or should we set them up?',
    },
  },
  app: {
    pages: {
      label: 'Screens',
      question: 'Which screens or flows must the app have?',
    },
    features: {
      label: 'Features',
      question: 'Which features does the app need, for example login, payments or notifications?',
    },
    hosting: {
      label: 'Platform',
      question: 'Which platforms do you need: Android, iOS, web?',
    },
  },
  design: {
    pages: {
      label: 'Deliverables',
      question: 'How many designs or sizes do you need, and for which uses?',
    },
    features: {
      label: 'Requirements',
      question: 'What must the design include, such as text, logo or colours?',
    },
    hosting: {
      label: 'File formats',
      question: 'Which file formats do you need, for example PNG, PDF or source files?',
    },
  },
  content: {
    pages: {
      label: 'Quantity',
      question: 'How many pieces do you need, and how long should each be?',
    },
    features: {
      label: 'Requirements',
      question: 'Which topics, tone and keywords should it cover?',
    },
    hosting: {
      label: 'Delivery format',
      question: 'Where should it be delivered or published, and in which format?',
    },
  },
  other: {},
};

export function getDecisions(type: ProjectType): DecisionDefinition[] {
  const overrides = BY_TYPE[type];
  return DECISION_IDS.map((id) => ({ ...BASE[id], ...overrides[id] }));
}

export function getDecision(type: ProjectType, id: DecisionId): DecisionDefinition {
  return { ...BASE[id], ...BY_TYPE[type][id] };
}
