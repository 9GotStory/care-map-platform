import { createContext, useContext } from 'react';

/**
 * Whether the person page shows a Deceased Person (#21), whose record is kept and not added
 * to. The page says so once; whatever offers to record something more asks here.
 */
export const RecordClosed = createContext(false);

export const useRecordClosed = () => useContext(RecordClosed);
