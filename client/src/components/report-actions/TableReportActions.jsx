/** Print, Excel and PDF for a report drawn as one table inside `box` (a ref). */
import ReportActions from './ReportActions';
import { fromTable, headingOf } from './report';

export default function TableReportActions({ box, title, dates, excel }) {
  return <ReportActions name={title} excel={excel} getReport={() => ({ heading: headingOf(title, dates), ...fromTable(box.current.querySelector('table')) })} />;
}
