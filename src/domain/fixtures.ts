import type { ModelOutput } from './schema';

/** The problem statement's own example, used across tests and as the in-app demo request. */
export const EXAMPLE_REQUEST = 'Build a modern website quickly';

export const EXAMPLE_MODEL_OUTPUT: ModelOutput = {
  projectType: 'website',
  items: [
    {
      category: 'deliverable',
      claim: 'A website is requested',
      sourceQuote: 'Build a ... website',
      label: 'confirmed',
      reason: '',
    },
    {
      category: 'style',
      claim: 'The style should be modern',
      sourceQuote: 'modern',
      label: 'confirmed',
      reason: '',
    },
  ],
  decisions: [
    {
      id: 'deadline',
      sourceQuote: 'quickly',
      addressed: true,
      summary: 'It should be built quickly',
    },
  ],
};

export const BAKERY_REQUEST =
  'Hi! I run a bakery and need a 5 page website with a contact form and online orders. ' +
  'I will send the photos and text. Please finish by 20 December. Budget is Rs 40,000.';

export const BAKERY_MODEL_OUTPUT: ModelOutput = {
  projectType: 'website',
  items: [
    {
      category: 'deliverable',
      claim: 'A website for a bakery',
      sourceQuote: 'a 5 page website',
      label: 'confirmed',
      reason: '',
    },
    {
      category: 'feature',
      claim: 'A contact form',
      sourceQuote: 'a contact form',
      label: 'confirmed',
      reason: '',
    },
    {
      category: 'feature',
      claim: 'Online orders',
      sourceQuote: 'online orders',
      label: 'confirmed',
      reason: '',
    },
  ],
  decisions: [
    { id: 'pages', sourceQuote: 'a 5 page website', addressed: true, summary: '5 pages' },
    {
      id: 'features',
      sourceQuote: 'a contact form and online orders',
      addressed: true,
      summary: 'Contact form and online orders',
    },
    {
      id: 'deadline',
      sourceQuote: 'finish by 20 December',
      addressed: true,
      summary: 'Finish by 20 December',
    },
    {
      id: 'contentOwner',
      sourceQuote: 'I will send the photos and text',
      addressed: true,
      summary: 'Client sends photos and text',
    },
    {
      id: 'budget',
      sourceQuote: 'Budget is Rs 40,000',
      addressed: true,
      summary: 'Budget is Rs 40,000',
    },
  ],
};
