'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { DietBuilder } from '@/components/diet-builder';

export default function DietPlanBuilderPage() {
  const params = useParams<{ id: string }>();
  if (!params?.id) return null;
  return <DietBuilder planId={params.id} />;
}
