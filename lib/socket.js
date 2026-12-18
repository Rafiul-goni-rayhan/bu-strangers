'use client';
import { io } from 'socket.io-client';

// পুরো সাইটে একটাই কানেকশন
export const socket = io({ autoConnect: false });
