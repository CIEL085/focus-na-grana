import { motion, type HTMLMotionProps } from 'motion/react';

import { staggerContainer, staggerItem } from './motion';

/**
 * Lista com entrada em cascata (stagger de 40ms, §6). Envolva os itens em <StaggerItem>.
 * Com animações reduzidas o MotionConfig do app tira o deslocamento e fica só o fade.
 */
export function Stagger(props: HTMLMotionProps<'div'>) {
  return <motion.div variants={staggerContainer} initial="hidden" animate="visible" {...props} />;
}

export function StaggerItem(props: HTMLMotionProps<'div'>) {
  return <motion.div variants={staggerItem} {...props} />;
}
